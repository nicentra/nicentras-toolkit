// A sending that outlasts the background script's idle time (#7). Firefox stops
// an idle event page after `extensions.background.idle.timeout` (30 seconds by
// default, 3 here), and a request under way does not count as busy: without
// being kept awake, a check that the app answers late is cut off.
//
// The tests share one Firefox, and each passes alone and in any order: what one
// needs of the browser and of the app is given by the hooks or by itself.
import { By, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { type BackgroundChange, startFirefox, type Toolkit } from "./firefox.ts";
import { button, connect, openPopup } from "./pages.ts";
import { type AppStandIn, type StandIn, standInApp, standInSite } from "./stand-ins.ts";

const IDLE = 3_000;
/** Longer than two idle times, so that no one reset of the timer covers it. */
const CHECK = 8_000;
const TOKEN = "the token of the test";
const CHECK_PATH = "/api/extension/sessions/localhost/check";
const DONE = "localhost Sent 1 cookie. Signed in as the account of the test.";
const RESULTS = By.css("[aria-label='What came of it']");

let toolkit: Toolkit;
let app: AppStandIn;
let site: StandIn;

beforeAll(async () => {
  app = await standInApp({
    token: TOKEN,
    sites: [
      { site: "localhost", wanted: true, saved: null, storage: [], checks: true },
    ],
    signedInAs: "the account of the test",
  });
  site = await standInSite({
    cookie: { name: "session", value: "the session of the test" },
    storage: { name: "unwanted", value: "the page value of the test" },
  });
  toolkit = await startFirefox({
    preferences: { "extensions.background.idle.timeout": IDLE },
  });

  const { driver } = toolkit;
  await driver.get(site.url);
  await driver.wait(until.elementLocated(By.xpath("//p[text()='Signed in.']")), 10_000);
  await driver.switchTo().newWindow("tab");
  await driver.get(toolkit.page("options.html"));
  await connect(driver, app.url, TOKEN);
  await siteListed(driver);

  // A sending that goes through, before the checks are slow. Its click is where
  // Firefox gives the leave to read the site: no script may ask for it, and the
  // popup cannot. The popup's tests compare with what it leaves.
  await button(driver, "Send sessions").click();
  const results = await driver.wait(until.elementLocated(RESULTS), 10_000);
  await driver.wait(until.elementTextIs(results, DONE), 10_000);
  app.checkAfter = CHECK;
});

beforeEach(() => {
  app.happened.length = 0;
});

afterAll(async () => {
  await toolkit?.quit();
  await app?.close();
  await site?.close();
});

it("ends a sending from the options page whose check outlasts the idle time, and says it", async () => {
  const { driver } = toolkit;
  await openOptions(driver);
  const began = Date.now();
  await button(driver, "Send sessions").click();

  const results = await driver.wait(until.elementLocated(RESULTS), CHECK + 10_000);
  expect(await results.getText()).toBe(DONE);
  const ended = Date.now();
  expect(checks()).toEqual(["answered"]);
  expect(stops(await toolkit.backgroundChanges(), began, ended)).toEqual([]);

  // Kept awake for the sending and no longer: Firefox stops it once idle.
  await driver.wait(
    async () => stops(await toolkit.backgroundChanges(), ended, Infinity).length > 0,
    IDLE + 5_000,
    "The background script was kept awake after the sending.",
  );
});

it("ends a sending from the popup that was closed, and the popup says it when opened again", async () => {
  const { driver } = toolkit;
  await openPopup(driver, toolkit.page("popup.html"));
  const before = await sentLine(driver);

  await button(driver, "Send sessions").click();
  await driver.wait(checkAsked, 5_000, "No check was asked.");
  // The popup closes; the sending goes on without it.
  await driver.get("about:blank");
  await driver.wait(() => checks().includes("answered"), CHECK + 10_000);
  expect(checks()).toEqual(["answered"]);

  await openPopup(driver, toolkit.page("popup.html"));
  await driver.wait(
    async () => (await sentLine(driver)) !== before,
    5_000,
    "The popup still says the sending before.",
  );
  expect(await sentLine(driver)).toMatch(/^Last sent .*: 1 of 1 site sent\.$/);
});

it("says a sending that was cut off all the same as not finished, and how far it got", async () => {
  const { driver } = toolkit;
  await openOptions(driver);

  await button(driver, "Send sessions").click();
  await driver.wait(checkAsked, 5_000, "No check was asked.");
  // As when Firefox quits or crashes in the middle.
  await toolkit.stopBackground();

  const unfinished = By.xpath(
    "//p[span[starts-with(text(), 'The last sending did not finish')]]",
  );
  // The app had taken the site's session: it was cut off during the check.
  const cutOff =
    /^The last sending did not finish: it began .+, with localhost, and the app took it\.$/;
  const said = await driver.wait(until.elementLocated(unfinished), 10_000);
  expect(await said.getText()).toMatch(cutOff);
  expect(checks()).toEqual(["dropped"]);

  // The popup says it too, next to the last sending that went through.
  await openPopup(driver, toolkit.page("popup.html"));
  const told = await driver.wait(until.elementLocated(unfinished), 10_000);
  expect(await told.getText()).toMatch(cutOff);
  expect(await sentLine(driver)).toMatch(/^Last sent .*: 1 of 1 site sent\.$/);
});

/** Open the options page and wait until it lists the site. */
async function openOptions(driver: WebDriver): Promise<void> {
  await driver.get(toolkit.page("options.html"));
  await siteListed(driver);
}

async function siteListed(driver: WebDriver): Promise<void> {
  await driver.wait(
    until.elementLocated(By.xpath("//li[.//label[text()='localhost']]")),
    10_000,
  );
}

/** Whether the stand-in was asked for a check. */
function checkAsked(): boolean {
  return app.happened.some((h) => h.path === CHECK_PATH && h.what === "came");
}

/** What became of each check the stand-in was asked: answered or dropped. */
function checks(): string[] {
  return app.happened
    .filter((h) => h.path === CHECK_PATH && h.what !== "came")
    .map((h) => h.what);
}

/** When the background script was stopped between `from` and `to`. */
function stops(changes: BackgroundChange[], from: number, to: number): number[] {
  return changes
    .filter(
      (change) => change.state === "stopped" && change.at > from && change.at < to,
    )
    .map((change) => change.at);
}

/**
 * The popup's line of the last sending. It says "Nothing sent yet." until it has
 * read what is kept, so this waits for the line.
 */
async function sentLine(driver: WebDriver): Promise<string> {
  const line = await driver.wait(
    until.elementLocated(By.xpath("//p[starts-with(text(), 'Last sent')]")),
    10_000,
  );
  return line.getText();
}
