// The values of a site's page where the site is not loaded in a tab (#21):
// Firefox unloads tabs, and leaves those of a restored session unloaded, and
// no script runs in such a tab. The extension then reads the page in a tab of
// its own and closes it again, and wakes none of the owner's.
import { By, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { button, connect, connected, inExtension, whatIsThere } from "./pages.ts";
import { type AppStandIn, type StandIn, standInApp, standInSite } from "./stand-ins.ts";

const TOKEN = "the token of the test";
const COOKIE = { name: "session", value: "the session of the test" };
const STORAGE = { name: "bcTokenSha", value: "the page value of the test" };
/** What a sending says where no page of the site could be read for the value. */
const UNREAD =
  "The page of localhost could not be read for bcTokenSha, as it did not load: open localhost in a tab and send again.";

let toolkit: Toolkit;
let app: AppStandIn;
let site: StandIn;

beforeAll(async () => {
  app = await standInApp({
    token: TOKEN,
    sites: [
      {
        site: "localhost",
        wanted: true,
        saved: null,
        storage: [STORAGE.name],
        checks: false,
      },
    ],
    signedInAs: "the account of the test",
  });
  site = await standInSite({ cookie: COOKIE, storage: STORAGE });
  toolkit = await startFirefox();
});

afterAll(async () => {
  await toolkit?.quit();
  await app?.close();
  await site?.close();
});

beforeEach(({ onTestFailed }) => {
  onTestFailed(async () => {
    console.log(await whatIsThere(toolkit.driver, "localhost"));
  });
});

it("reads the page's value in a hidden tab of its own where the site's tab is unloaded, and leaves that tab unloaded", async () => {
  const { driver } = toolkit;
  await driver.get(toolkit.page("options.html"));

  // The owner signed in to the site in a tab that Firefox has since unloaded.
  const owners = await inExtension<number>(
    driver,
    `const tab = await browser.tabs.create({ url: args[0] + "/", active: false });
     return tab.id;`,
    site.url,
  );
  await waitForTab(driver, owners, false);
  await inExtension(driver, `await browser.tabs.discard(args[0]);`, owners);
  await waitForTab(driver, owners, true);

  await connect(driver, app.url, TOKEN);
  const from = (await toolkit.tabChanges()).length;
  expect(await sendAndSay(driver)).toBe("localhost Sent 1 cookie.");

  expect(lastPut()).toEqual({
    cookies: [expect.objectContaining({ name: COOKIE.name })],
    storage: { [STORAGE.name]: STORAGE.value },
  });
  // The owner's tab is as it was, and the extension's own is gone.
  expect(await tabs(driver)).toEqual([
    { url: toolkit.page("options.html"), discarded: false },
    { url: `${site.url}/`, discarded: true },
  ]);
  // The tab strip had it for the moment until it was hidden, and the site's
  // page was loaded only after that.
  const changes = (await toolkit.tabChanges())
    .slice(from)
    .filter(({ change, url }) => change !== "load" || url !== "about:blank");
  expect(changes.map(({ change, hidden }) => ({ change, hidden }))).toEqual([
    { change: "open", hidden: false },
    { change: "hide", hidden: true },
    { change: "load", hidden: true },
    { change: "close", hidden: true },
  ]);
  expect(changes[2]?.url).toBe(`${site.url}/`);
});

it("says that the page could not be read where the site has no tab, and leaves no tab behind", async () => {
  const { driver } = toolkit;
  // The test before gave the extension leave to read the site. Now no tab of
  // it is open: the extension opens https://localhost/, where nothing answers.
  await inExtension(
    driver,
    `const tabs = await browser.tabs.query({ url: "*://localhost/*" });
     await browser.tabs.remove(tabs.map((tab) => tab.id));`,
  );
  await driver.wait(
    async () => (await tabs(driver)).length === 1,
    10_000,
    "The site's tab was not closed.",
  );

  expect(await sendAndSay(driver)).toBe(`localhost Sent 1 cookie. ${UNREAD}`);
  expect(lastPut()).toMatchObject({ storage: {} });
  expect(await tabs(driver)).toEqual([
    { url: toolkit.page("options.html"), discarded: false },
  ]);

  // The site's row says it, also once the page is opened again.
  const row = By.xpath(
    `//li[.//label[text()='localhost']]//p[normalize-space()="${UNREAD}"]`,
  );
  await driver.wait(until.elementLocated(row), 10_000);
  await driver.navigate().refresh();
  await connected(driver, app.url);
  await driver.wait(until.elementLocated(row), 10_000);
});

/** Click "Send sessions" and give back what came of it, once it is there. */
async function sendAndSay(driver: WebDriver): Promise<string> {
  const before = app.arrived.length;
  await driver.wait(
    until.elementLocated(By.xpath("//button[text()='Send sessions']")),
    10_000,
  );
  // A result of a sending before is taken away when the next one begins.
  await button(driver, "Send sessions").click();
  await driver.wait(
    () => app.arrived.slice(before).some((arrival) => arrival.method === "PUT"),
    30_000,
    "Nothing was sent.",
  );
  const results = await driver.wait(
    until.elementLocated(By.css("[aria-label='What came of it']")),
    10_000,
  );
  return await results.getText();
}

/** The cookies (by name) and the page's values of the last session the app got. */
function lastPut(): { cookies: unknown[]; storage: unknown } {
  const put = app.arrived.filter((arrival) => arrival.method === "PUT").at(-1);
  const body = put?.body as { cookies: unknown[]; storage: unknown };
  return { cookies: body.cookies, storage: body.storage };
}

/** Every tab of the browser: its address and whether it is unloaded. */
function tabs(driver: WebDriver): Promise<{ url: string; discarded: boolean }[]> {
  return inExtension(
    driver,
    `return (await browser.tabs.query({})).map(({ url, discarded }) => ({ url, discarded }));`,
  );
}

/**
 * Wait until the site's page is loaded in the tab `id`, and the tab unloaded,
 * or not. A new tab's blank page is loaded before the site's begins to, and
 * one unloaded then is a blank tab, and none of the site's.
 */
async function waitForTab(
  driver: WebDriver,
  id: number,
  discarded: boolean,
): Promise<void> {
  const there = { status: "complete", url: `${site.url}/`, discarded };
  await driver.wait(
    async () => {
      const tab = await inExtension<typeof there>(
        driver,
        `const { status, url, discarded } = await browser.tabs.get(args[0]);
         return { status, url, discarded };`,
        id,
      );
      return (
        tab.status === there.status &&
        tab.url === there.url &&
        tab.discarded === discarded
      );
    },
    10_000,
    `The site's tab ${id} was not loaded${discarded ? " and then unloaded" : ""}.`,
  );
}
