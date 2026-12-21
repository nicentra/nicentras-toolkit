import { By, Key, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { GALLERY } from "../../src/test/e-hentai.ts";
import {
  EHENTAI,
  type EHentaiStandIn,
  EXHENTAI,
  standInEHentai,
  SUGGESTED,
} from "./e-hentai.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";

let toolkit: Toolkit;
let ehentai: EHentaiStandIn;

beforeAll(async () => {
  ehentai = standInEHentai();
  toolkit = await startFirefox({ sites: ehentai.sites });
});

afterAll(async () => {
  await toolkit?.quit();
});

/** Open the search of `host` and wait for the builder's button, which the content script draws. */
async function openSearch(driver: WebDriver, host = EHENTAI) {
  await driver.get(`https://${host}/`);
  try {
    await driver.wait(until.elementLocated(By.id("nexh_qb_btn")), 10_000);
  } catch (error) {
    const root = await driver.executeScript(
      "return document.documentElement.outerHTML",
    );
    throw new Error(
      `The query builder's button was not drawn at ${await driver.getCurrentUrl()}:\n${String(root).slice(0, 2000)}`,
      { cause: error },
    );
  }
}

/** Open the query builder, and wait for its dialog. */
async function openBuilder(driver: WebDriver) {
  await driver.findElement(By.id("nexh_qb_btn")).click();
  await driver.wait(until.elementLocated(By.css("dialog#nexh_panel[open]")), 10_000);
}

/** What the items of a list of the options page read, words for a screen reader included. */
const listed = (driver: WebDriver, list: string) =>
  driver.executeScript<string[]>(
    `return [...document.querySelectorAll('ul[aria-label="${list}"] > li')].map((item) => item.textContent);`,
  );

it("builds a query from the lists, searches with it as the script writes it, and counts it", async () => {
  const { driver } = toolkit;
  await driver.get(toolkit.page("options.html"));
  const add = await driver.wait(
    until.elementLocated(
      By.xpath(
        "//div[@role='group'][.//label[normalize-space()='Add to content']]//input",
      ),
    ),
    10_000,
  );
  await add.sendKeys("f:stockings, x:incest", Key.ENTER);
  await driver.wait(
    until.elementLocated(By.xpath("//h3[normalize-space()='Content (2)']")),
    10_000,
    "The content tags were not added on the options page.",
  );
  // Firefox gave the extension its sites and their API when it installed it.
  expect(
    await driver.findElements(By.xpath("//button[text()='Allow it on E-Hentai']")),
  ).toEqual([]);

  await openSearch(driver);
  await driver.findElement(By.id("f_search")).sendKeys("female:stockings lighthouse");
  await openBuilder(driver);
  await driver.findElement(By.css('button[aria-label="Exclude x:incest"]')).click();
  await driver
    .findElement(By.css('dialog#nexh_panel input[value="Apply & Search"]'))
    .click();

  const query = 'f:"stockings"$ -x:"incest"$ lighthouse';
  await driver.wait(
    () => ehentai.visited.at(-1)?.search === query,
    10_000,
    `E-Hentai was not asked for the search: ${JSON.stringify(ehentai.visited)}.`,
  );
  await driver.wait(
    async () =>
      (await driver.findElement(By.id("f_search")).getAttribute("value")) === query,
    10_000,
  );

  await driver.get(toolkit.page("options.html"));
  await driver.wait(
    async () =>
      JSON.stringify(await listed(driver, "Content")) ===
      JSON.stringify(["f:stockings1, searched 1 time", "x:incest1, searched 1 time"]),
    10_000,
    "The search was not counted on the options page.",
  );
});

it("offers the artists the site's API suggests, in its order, asked by the background script", async () => {
  const { driver } = toolkit;
  await openSearch(driver);
  await openBuilder(driver);
  const asks = ehentai.asked.length;

  await driver.findElement(By.css('input[aria-label="Other artist…"]')).sendKeys("ar");

  const options = By.css(
    'dialog#nexh_panel [role="listbox"]:not([hidden]) [role="option"]',
  );
  await driver.wait(
    async () => (await driver.findElements(options)).length === SUGGESTED.length,
    10_000,
    `The API's artists were not offered; it was asked ${JSON.stringify(ehentai.asked.slice(asks))}.`,
  );
  const offered = await Promise.all(
    (await driver.findElements(options)).map((option) => option.getText()),
  );
  expect(offered).toEqual(SUGGESTED.map(({ name }) => name));
  const [ask] = ehentai.asked.slice(asks);
  expect(JSON.parse(ask?.body ?? "null")).toEqual({
    method: "tagsuggest",
    text: "a:ar",
  });
  // Not the page: the extension's background script asked.
  expect(ask?.origin).not.toBe(`https://${EHENTAI}`);
});

it("opens the tool's section of the options page from the gear of a gallery's torrents", async () => {
  const { driver } = toolkit;
  await driver.get(
    `https://${EXHENTAI}/gallerytorrents.php?gid=${GALLERY.gid}&t=${GALLERY.token}`,
  );
  const gear = await driver.wait(until.elementLocated(By.id("nexh_gear")), 10_000);
  const pageTab = await driver.getWindowHandle();
  const tabs = (await driver.getAllWindowHandles()).length;
  const section = `${toolkit.page("options.html")}#eh-nhanced`;

  await gear.click();
  await driver.wait(
    async () => (await driver.getAllWindowHandles()).length === tabs + 1,
    10_000,
    "The options page was not opened.",
  );
  let opened: string | undefined;
  for (const handle of await driver.getAllWindowHandles()) {
    await driver.switchTo().window(handle);
    if ((await driver.getCurrentUrl()) === section) opened = handle;
  }
  expect(opened).toBeDefined();
  if (opened) await driver.switchTo().window(opened);
  // At the section: its heading is at the top of the window, once the page
  // has drawn it and the section has risen into place.
  let place = "";
  await driver
    .wait(async () => {
      place = await driver.executeScript<string>(
        `const heading = document.getElementById("eh-nhanced");
         return JSON.stringify({ top: heading?.getBoundingClientRect().top, scrollY });`,
      );
      const { top } = JSON.parse(place) as { top?: number };
      return top !== undefined && Math.abs(top) < 1;
    }, 10_000)
    .catch(() => {
      throw new Error(`The options page is not at the tool's section: ${place}`);
    });
  await driver.close();
  await driver.switchTo().window(pageTab);
});
