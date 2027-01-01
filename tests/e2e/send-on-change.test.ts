// A site's session sent by itself when it changes (#4), for what only a real
// Firefox shows: that a cookie's change starts the background script that
// Firefox has stopped, that an alarm starts it again once the site has rested,
// and that with the switch off a cookie's change starts nothing. The minute's
// rest is the real one, so this takes a while.
import { By, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { type BackgroundChange, startFirefox, type Toolkit } from "./firefox.ts";
import {
  button,
  connect,
  connected,
  inExtension,
  openPopup,
  whatIsThere,
} from "./pages.ts";
import {
  type AppStandIn,
  marked,
  type StandIn,
  standInApp,
  standInSite,
} from "./stand-ins.ts";

/** Firefox stops the background script after this long without anything to do. */
const IDLE = 2_000;
const TOKEN = "the token of the test";
const COOKIE = { name: "session", value: "the session of the test" };
const STORAGE = { name: "bcTokenSha", value: "the page value of the test" };
const SWITCH = "Send a site again when its session changes";

let toolkit: Toolkit;
let app: AppStandIn;
let site: StandIn;
/** The tab the site is open in, and the one the extension's pages are opened in. */
let sites: string;
let pages: string;

beforeAll(async () => {
  app = await standInApp({
    token: TOKEN,
    sites: [
      {
        site: "localhost",
        wanted: true,
        saved: null,
        storage: [STORAGE.name],
        checks: true,
      },
    ],
    signedInAs: "the account of the test",
  });
  site = await standInSite({ cookie: COOKIE, storage: STORAGE });
  toolkit = await startFirefox({
    preferences: { "extensions.background.idle.timeout": IDLE },
  });

  // The owner is signed in to the site, and has sent it once: that click gave
  // the extension leave to read it.
  const { driver } = toolkit;
  sites = await driver.getWindowHandle();
  await driver.get(site.url);
  await driver.switchTo().newWindow("tab");
  pages = await driver.getWindowHandle();
  await driver.get(toolkit.page("options.html"));
  await connect(driver, app.url, TOKEN);
  await driver.wait(until.elementLocated(row()), 10_000);
  await sendByClick(driver);
});

afterAll(async () => {
  await toolkit?.quit();
  await app?.close();
  await site?.close();
});

beforeEach(({ onTestFailed }) => {
  onTestFailed(async () => {
    console.log(await toolkit.backgroundChanges());
    await toolkit.driver.switchTo().window(pages);
    await toolkit.driver.get(toolkit.page("options.html"));
    console.log(await whatIsThere(toolkit.driver, "localhost"));
  });
});

it("starts nothing for a cookie's change while the switch is off", async () => {
  expect(await startsOnVisit("before")).toEqual([]);
});

it("sends the site's new session by itself, without a click, once the switch is on", async () => {
  const { driver } = toolkit;
  await driver.get(toolkit.page("options.html"));
  await connected(driver, app.url);
  await turn(driver, true);
  await startsOnceMore();

  const before = app.arrived.length;
  const opened = (await toolkit.tabChanges()).length;
  const visited = Date.now();
  const starts = await startsOnVisit("after");
  expect(starts).toHaveLength(1);

  // The script is stopped while the site rests, and the alarm starts it.
  await driver.wait(
    () => puts(before).length > 0,
    90_000,
    "Nothing was sent by itself.",
  );
  expect(Date.now() - visited).toBeGreaterThan(60_000);
  const since = (await toolkit.backgroundChanges()).filter(({ at }) => at > visited);
  expect(states(since).slice(0, 5)).toEqual([
    "starting",
    "running",
    "suspending",
    "stopped",
    "starting",
  ]);
  expect(puts(before)).toEqual([
    {
      cookies: [
        expect.objectContaining({
          name: COOKIE.name,
          value: encodeURIComponent(marked(COOKIE.value, "after")),
        }),
      ],
      storage: { [STORAGE.name]: marked(STORAGE.value, "after") },
      userAgent: expect.stringContaining("Firefox/"),
    },
  ]);
  // No check was asked, and no tab opened for it.
  expect(app.arrived.slice(before).map(({ method }) => method)).not.toContain("POST");
  const tabs = (await toolkit.tabChanges()).slice(opened);
  expect(tabs.filter(({ change }) => change === "open")).toEqual([]);

  await openPopup(driver, toolkit.page("popup.html"));
  const last = await driver.wait(
    until.elementLocated(By.xpath("//p[starts-with(text(), 'Last sent by itself')]")),
    10_000,
  );
  expect(await last.getText()).toMatch(/: localhost\.$/);
}, 150_000);

it("is not followed by a sending by itself where a click opened the site's page itself", async () => {
  const { driver } = toolkit;
  await driver.get(toolkit.page("options.html"));
  await connected(driver, app.url);
  await driver.wait(until.elementLocated(row()), 10_000);
  // The site's tab is unloaded: the click has the extension open the site's
  // page, which signs the browser in anew.
  await inExtension(
    driver,
    `const [tab] = await browser.tabs.query({ url: "*://localhost/*" });
     await browser.tabs.discard(tab.id);`,
  );
  const before = app.arrived.length;

  await sendByClick(driver);

  // What the page the extension opened set, without the mark of the visit before.
  expect(puts(before)).toMatchObject([
    {
      cookies: [{ value: encodeURIComponent(COOKIE.value) }],
      storage: { [STORAGE.name]: STORAGE.value },
    },
  ]);
  await driver.sleep(1_000);
  expect(
    await inExtension(
      driver,
      `const name = "mediaToolkit.toSend";
       return (await browser.storage.local.get(name))[name] ?? {};`,
    ),
  ).toEqual({});
});

it("starts nothing for a cookie's change once the switch is off again", async () => {
  const { driver } = toolkit;
  await driver.get(toolkit.page("options.html"));
  await connected(driver, app.url);
  await turn(driver, false);
  await startsOnceMore();

  expect(await startsOnVisit("off")).toEqual([]);
});

/** Click "Send sessions" on the options page, and wait for what came of it. */
async function sendByClick(driver: WebDriver): Promise<void> {
  const send = button(driver, "Send sessions");
  await driver.wait(until.elementIsEnabled(send), 10_000);
  await send.click();
  await driver.wait(
    until.elementLocated(By.css("[aria-label='What came of it']")),
    20_000,
  );
}

/** Turn the switch on or off, as a click does, and wait until it is followed. */
async function turn(driver: WebDriver, on: boolean): Promise<void> {
  const flag = await driver.wait(
    until.elementLocated(
      By.xpath(
        `//div[@role='group'][.//label[normalize-space()='${SWITCH}']]//*[@role='switch']`,
      ),
    ),
    10_000,
  );
  await flag.click();
  await driver.wait(
    async () => (await flag.getAttribute("aria-checked")) === String(on),
    5_000,
  );
  await driver.wait(
    async () =>
      (await inExtension<boolean>(
        driver,
        `const { "mediaToolkit.wantedSites": names } =
           await browser.storage.local.get("mediaToolkit.wantedSites");
         return names !== undefined && names !== null;`,
      )) === on,
    10_000,
    `The background script did not follow the switch ${on ? "on" : "off"}.`,
  );
}

/** Wait until the background script was started once more, and has been stopped a while since. */
async function startsOnceMore(): Promise<void> {
  const from = Date.now();
  const { driver } = toolkit;
  await driver.get("about:blank");
  await driver.wait(
    async () => {
      const changes = await toolkit.backgroundChanges();
      return (
        changes.some(({ at, state }) => at > from && state === "starting") &&
        changes.at(-1)?.state === "stopped" &&
        Date.now() - (changes.at(-1)?.at ?? 0) > 1_000
      );
    },
    20_000,
    "The background script was not started once more, and stopped.",
  );
}

/**
 * Visit the site in its tab, which signs the browser in with a new
 * cookie, once the background script is stopped: when it was started for it.
 */
async function startsOnVisit(mark: string): Promise<number[]> {
  const { driver } = toolkit;
  await driver.switchTo().window(pages);
  await driver.get("about:blank");
  await driver.wait(
    async () => (await toolkit.backgroundChanges()).at(-1)?.state === "stopped",
    IDLE + 20_000,
    "The background script was not stopped.",
  );
  const visited = Date.now();
  await driver.switchTo().window(sites);
  await driver.get(`${site.url}/?as=${mark}`);
  await driver.wait(until.elementLocated(By.xpath("//p[text()='Signed in.']")), 10_000);
  await driver.sleep(1_500);
  await driver.switchTo().window(pages);
  return (await toolkit.backgroundChanges())
    .filter(({ at, state }) => at >= visited && state === "starting")
    .map(({ at }) => at);
}

const states = (changes: BackgroundChange[]) => changes.map(({ state }) => state);

const row = () => By.xpath("//li[.//label[text()='localhost']]");

/** The sessions the app got from its request number `from` on, in order. */
const puts = (from: number) =>
  app.arrived
    .slice(from)
    .filter(({ method }) => method === "PUT")
    .map(({ body }) => body);
