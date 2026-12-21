// A site signed in to in a container tab (#5): its session is read from the
// container's cookie store, and the page's value from a tab of that container.
// The container is made in the tests' own Firefox, through the extension's
// page, and a cookie is put into it there.
import { By, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { button, connect, connected, inExtension, whatIsThere } from "./pages.ts";
import {
  type AppStandIn,
  marked,
  type StandIn,
  standInApp,
  standInSite,
} from "./stand-ins.ts";

const TOKEN = "the token of the test";
const COOKIE = { name: "session", value: "the session of the test" };
const STORAGE = { name: "bcTokenSha", value: "the page value of the test" };
/** A cookie that only the container has, put there with `cookies.set`. */
const OWN = { name: "container_only", value: "the cookie of the container" };
const CONTAINER = "Test";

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

// A test that fails says what the page showed and what the browser had: the
// stores a site is read from are the browser's to say, and it says them
// otherwise on another system.
beforeEach(({ onTestFailed }) => {
  onTestFailed(async () => {
    console.log(await whatIsThere(toolkit.driver, "localhost"));
  });
});

it("sends a site signed in to in a container only, with the container's cookies and its tab's value", async () => {
  const { driver } = toolkit;
  await driver.get(toolkit.page("options.html"));

  // The owner signs in to the site in a container tab, and nowhere else.
  await inExtension(
    driver,
    `const [url, name, cookie] = args;
     const { cookieStoreId } = await browser.contextualIdentities.create({
       name, color: "blue", icon: "fingerprint",
     });
     await browser.cookies.set({ url: url + "/", storeId: cookieStoreId, ...cookie });
     await browser.tabs.create({ url: url + "/?as=container", cookieStoreId, active: false });`,
    site.url,
    CONTAINER,
    OWN,
  );
  await waitForTabs(driver, 1);

  await connect(driver, app.url, TOKEN);
  expect(await sendAndSay(driver)).toBe(
    `localhost Sent 2 cookies, read from the container "${CONTAINER}".`,
  );
  expect(lastPut()).toEqual({
    cookies: [
      expect.objectContaining({
        name: OWN.name,
        value: OWN.value,
        domain: "localhost",
      }),
      expect.objectContaining({
        name: COOKIE.name,
        value: encodeURIComponent(marked(COOKIE.value, "container")),
      }),
    ],
    storage: { [STORAGE.name]: marked(STORAGE.value, "container") },
  });
});

it("sends the store chosen in the options where the default store and a container both have the site's cookies", async () => {
  const { driver } = toolkit;

  // It goes on from the test before, whose sending gave the extension leave
  // to read the site: without leave, a site's row says nothing of its stores.
  // Now signed in to it in a tab of no container as well, as another account.
  await inExtension(
    driver,
    `await browser.tabs.create({ url: args[0] + "/?as=default", active: false });`,
    site.url,
  );
  await waitForTabs(driver, 2);
  // Opened again, the page connects by itself with the token it keeps, and
  // lists the sites once: nothing takes the row away again under the test.
  await driver.navigate().refresh();
  await connected(driver, app.url);

  // Until one is chosen, the default store.
  const choice = await driver.wait(
    until.elementLocated(By.css("[aria-label='Read localhost from']")),
    10_000,
  );
  const chosen = await choice.findElement(By.css("[data-slot='select-value']"));
  await driver.wait(until.elementTextIs(chosen, "No container"), 10_000);
  expect(await sendAndSay(driver)).toBe("localhost Sent 1 cookie.");
  expect(lastPut()).toEqual({
    cookies: [
      expect.objectContaining({
        name: COOKIE.name,
        value: encodeURIComponent(marked(COOKIE.value, "default")),
      }),
    ],
    storage: { [STORAGE.name]: marked(STORAGE.value, "default") },
  });

  // The container chosen is the one sent from then on, its tab's value with it.
  await choice.click();
  const option = await driver.wait(
    until.elementLocated(
      By.xpath(`//*[@role='option'][normalize-space()='${CONTAINER}']`),
    ),
    10_000,
  );
  await driver.wait(until.elementIsVisible(option), 10_000);
  await option.click();
  await driver.wait(until.elementTextIs(chosen, CONTAINER), 10_000);

  expect(await sendAndSay(driver)).toBe(
    `localhost Sent 2 cookies, read from the container "${CONTAINER}".`,
  );
  expect(lastPut()).toEqual({
    cookies: expect.arrayContaining([
      expect.objectContaining({
        name: COOKIE.name,
        value: encodeURIComponent(marked(COOKIE.value, "container")),
      }),
    ]),
    storage: { [STORAGE.name]: marked(STORAGE.value, "container") },
  });
});

/** Click "Send sessions" and give back what came of it, once it is there. */
async function sendAndSay(driver: WebDriver): Promise<string> {
  const before = app.arrived.length;
  // The button is there once the sites are listed, which is after the page
  // says that it is connected.
  await driver.wait(
    until.elementLocated(By.xpath("//button[text()='Send sessions']")),
    10_000,
  );
  await button(driver, "Send sessions").click();
  await driver.wait(
    () => app.arrived.slice(before).some((arrival) => arrival.method === "PUT"),
    10_000,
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
  const body = put?.body as { cookies: { name: string }[]; storage: unknown };
  return {
    cookies: [...body.cookies].sort((a, b) => a.name.localeCompare(b.name)),
    storage: body.storage,
  };
}

/** Wait until `count` tabs of the site have loaded its page, which signs them in. */
async function waitForTabs(driver: WebDriver, count: number): Promise<void> {
  await driver.wait(
    async () =>
      (
        await inExtension<number[]>(
          driver,
          `return (await browser.tabs.query({ url: "*://localhost/*", status: "complete" })).map((tab) => tab.id);`,
        )
      ).length >= count,
    10_000,
    `${count} tabs of the site did not load.`,
  );
}
