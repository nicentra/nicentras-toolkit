import { By, until } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { button, connect, field, inExtension, openPopup, type } from "./pages.ts";
import { type AppStandIn, type StandIn, standInApp, standInSite } from "./stand-ins.ts";

const TOKEN = "the token of the test";
const COOKIE = { name: "session", value: "the session of the test" };
const STORAGE = { name: "bcTokenSha", value: "the page value of the test" };

/** A host the app answers at over HTTPS, as behind a proxy on another machine. */
const ELSEWHERE = "media-toolkit.example";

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
        checks: true,
      },
    ],
    signedInAs: "the account of the test",
  });
  site = await standInSite({ cookie: COOKIE, storage: STORAGE });
  toolkit = await startFirefox({ sites: { [ELSEWHERE]: app.answer } });
});

afterAll(async () => {
  await toolkit?.quit();
  await app?.close();
  await site?.close();
});

it("sends a site's session to the app from the options page", async () => {
  const { driver } = toolkit;

  // The owner is signed in to the site, and its page is open in a tab.
  await driver.get(site.url);
  await driver.wait(until.elementLocated(By.xpath("//p[text()='Signed in.']")), 10_000);

  await driver.switchTo().newWindow("tab");
  await driver.get(toolkit.page("options.html"));
  const status = await driver.wait(until.elementLocated(By.css("output")), 10_000);
  // The page fills the address in from what the extension keeps.
  const address = await field(driver, "Address of the app");
  await driver.wait(
    async () => (await address.getAttribute("value")) === "http://127.0.0.1:8000",
    10_000,
    "The options page did not show the address it starts with.",
  );

  // A wrong token is said as that.
  await type(driver, field(driver, "Address of the app"), app.url);
  await type(driver, field(driver, "Token"), "not the token of the test");
  await button(driver, "Connect").click();
  await driver.wait(
    until.elementTextIs(
      status,
      "The app did not take the token: That is not the token of this app.",
    ),
    10_000,
  );

  await type(driver, field(driver, "Token"), TOKEN);
  await button(driver, "Connect").click();
  await driver.wait(
    until.elementTextIs(status, `Connected to Media Toolkit at ${app.url}.`),
    10_000,
  );
  await driver.wait(
    until.elementLocated(By.xpath("//li[.//label[text()='localhost']]")),
    10_000,
  );

  // Leave to read the site is asked from the click, and Firefox grants it.
  await button(driver, "Send sessions").click();
  const results = await driver.wait(
    until.elementLocated(By.css("[aria-label='What came of it']")),
    10_000,
  );
  expect(await results.getText()).toBe(
    "localhost Sent 1 cookie. Signed in as the account of the test.",
  );

  const puts = app.arrived.filter((arrival) => arrival.method === "PUT");
  expect(puts).toEqual([
    {
      method: "PUT",
      path: "/api/extension/sessions/localhost",
      authorization: `Bearer ${TOKEN}`,
      body: {
        userAgent: expect.stringContaining("Firefox/"),
        cookies: [
          {
            name: COOKIE.name,
            value: encodeURIComponent(COOKIE.value),
            domain: "localhost",
            hostOnly: true,
            path: "/",
            secure: false,
            httpOnly: true,
            expires: null,
          },
        ],
        storage: { [STORAGE.name]: STORAGE.value },
      },
    },
  ]);

  // The sending's check is kept beside the site.
  const row = By.xpath("//li[.//label[text()='localhost']]");
  await driver.wait(
    until.elementTextContains(
      await driver.findElement(row),
      "Signed in as the account of the test, asked ",
    ),
    10_000,
  );

  // "Check" has the app ask the site again, with the token and nothing else.
  app.signedInAs = "another account of the test";
  const check = By.css("button[aria-label='Check localhost']");
  // The row may say the sending's check before the page has heard from the
  // app that it keeps the session, which is when "Check" is drawn.
  await driver.wait(until.elementLocated(check), 10_000);
  await driver.wait(until.elementIsEnabled(await driver.findElement(check)), 10_000);
  await driver.findElement(check).click();
  await driver.wait(
    until.elementTextContains(
      await driver.findElement(row),
      "Signed in as another account of the test, asked ",
    ),
    10_000,
  );
  const checks = app.arrived.filter(
    (arrival) => arrival.path === "/api/extension/sessions/localhost/check",
  );
  expect(checks).toHaveLength(2);
  expect(checks[1]).toEqual({
    method: "POST",
    path: "/api/extension/sessions/localhost/check",
    authorization: `Bearer ${TOKEN}`,
    body: undefined,
  });
  expect(app.arrived.filter((arrival) => arrival.method === "PUT")).toHaveLength(1);

  // The answer is still there when the page is opened again.
  await driver.navigate().refresh();
  await driver.wait(
    until.elementLocated(
      By.xpath(
        "//li[.//label[text()='localhost']]//p[contains(., 'Signed in as another account of the test, asked ')]",
      ),
    ),
    10_000,
  );

  // The popup says how the tool stands.
  await openPopup(driver, toolkit.page("popup.html"));
  const said = await driver.wait(until.elementLocated(By.css("output")), 10_000);
  await driver.wait(
    until.elementTextIs(said, `Connected to Media Toolkit at ${app.url}.`),
    10_000,
  );
  const last = await driver.findElement(
    By.xpath("//p[starts-with(text(), 'Last sent')]"),
  );
  expect(await last.getText()).toMatch(/: 1 of 1 site sent\.$/);
});

it("connects to the app on another machine over HTTPS, with leave to reach it from the click", async () => {
  const { driver } = toolkit;
  const address = `https://${ELSEWHERE}`;
  const mayReach = () =>
    inExtension<boolean>(
      driver,
      "return await browser.permissions.contains({ origins: [args[0]] });",
      `${address}/*`,
    );
  await driver.get(toolkit.page("options.html"));
  await driver.wait(until.elementLocated(By.css("output")), 10_000);
  expect(await mayReach()).toBe(false);
  const before = app.arrived.length;

  await connect(driver, address, TOKEN);

  expect(await mayReach()).toBe(true);
  // The app sends no CORS headers: only the leave has Firefox hand its answers over.
  expect(app.arrived.slice(before)).toContainEqual({
    method: "GET",
    path: "/api/extension/hello",
    authorization: `Bearer ${TOKEN}`,
    body: undefined,
  });
});
