import { By, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { DANBOORU, type DanbooruStandIn, standInDanbooru } from "./danbooru";
import { startFirefox, type Toolkit } from "./firefox";

let toolkit: Toolkit;
let danbooru: DanbooruStandIn;

beforeAll(async () => {
  danbooru = standInDanbooru();
  toolkit = await startFirefox({ sites: { [DANBOORU]: danbooru.answer } });
});

afterAll(async () => {
  await toolkit?.quit();
});

/** Open Danbooru's `path` and wait for the tool's bar, which the content script draws. */
async function openDanbooru(driver: WebDriver, path: string) {
  await driver.get(`https://${DANBOORU}${path}`);
  try {
    await driver.wait(
      until.elementLocated(By.css("#dbx-toolbar #search-box-form")),
      10_000,
    );
  } catch (error) {
    const root = await driver.executeScript(
      "return document.documentElement.outerHTML",
    );
    throw new Error(
      `The filter bar was not drawn at ${await driver.getCurrentUrl()}:\n${String(root).slice(0, 2000)}`,
      { cause: error },
    );
  }
}

it("searches with what the bar and a tag's button wrote", async () => {
  const { driver } = toolkit;
  await openDanbooru(driver, "/posts?tags=red_scarf");

  await driver.findElement(By.css('button[aria-label="General: any"]')).click();
  await driver.findElement(By.css('button[aria-label="Include two_cats"]')).click();

  await driver.wait(
    () => danbooru.visited.at(-1)?.tags === "rating:g red_scarf two_cats",
    10_000,
    `Danbooru was not asked for the search: ${JSON.stringify(danbooru.visited)}.`,
  );
  const input = await driver.wait(
    until.elementLocated(By.css("#dbx-toolbar #tags")),
    10_000,
  );
  expect(await input.getAttribute("value")).toBe("rating:g red_scarf two_cats");
});

it("lists a search saved in the page, and changes the open page from the options", async () => {
  const { driver } = toolkit;
  await openDanbooru(driver, "/posts?tags=red_scarf");
  const danbooruTab = await driver.getWindowHandle();

  await driver.findElement(By.xpath("//button[contains(., 'Saved searches')]")).click();
  await driver.findElement(By.xpath("//button[contains(., 'Save current')]")).click();
  const name = await driver.wait(
    until.elementLocated(By.xpath("//dialog//label[contains(., 'Name')]//input")),
    10_000,
  );
  await name.sendKeys("Scarves");
  await driver.findElement(By.xpath("//dialog//button[text()='Save']")).click();
  await driver.wait(
    until.elementLocated(
      By.xpath("//*[@role='status' and text()='Saved \"Scarves\".']"),
    ),
    10_000,
  );
  const pages = danbooru.visited.length;

  await driver.switchTo().newWindow("tab");
  await driver.get(toolkit.page("options.html"));
  await driver.wait(
    until.elementLocated(
      By.xpath("//ul[@aria-label='Saved searches']/li[@aria-label='Scarves']"),
    ),
    10_000,
    "The saved search is not listed on the options page.",
  );
  // Firefox gave the extension its content script's site when it installed it.
  expect(
    await driver.findElements(By.xpath("//button[text()='Allow it on Danbooru']")),
  ).toEqual([]);
  await driver
    .findElement(
      By.xpath(
        "//div[@role='group'][.//label[normalize-space()='+ and − beside the tags']]//*[@role='switch']",
      ),
    )
    .click();
  await driver.findElement(By.css('[aria-label="Show Date"]')).click();

  await driver.switchTo().window(danbooruTab);
  await driver.wait(
    async () =>
      (await driver.executeScript(
        `return document.documentElement.classList.contains("dbx-no-tag-buttons") &&
          ![...document.querySelectorAll(".dbx-field-label")].some((label) => label.textContent === "Date")`,
      )) === true,
    10_000,
    "The open Danbooru page did not take the change.",
  );
  expect(danbooru.visited).toHaveLength(pages);

  // The next test opens the options page itself.
  const [, optionsTab] = await driver.getAllWindowHandles();
  if (optionsTab) {
    await driver.switchTo().window(optionsTab);
    await driver.close();
    await driver.switchTo().window(danbooruTab);
  }
});

it("opens the tool's section of the options page from the gear, in one tab", async () => {
  const { driver } = toolkit;
  await openDanbooru(driver, "/posts");
  const danbooruTab = await driver.getWindowHandle();
  const section = `${toolkit.page("options.html")}#danbooru-nhanced`;

  const optionsTab = async () => {
    for (const handle of await driver.getAllWindowHandles()) {
      await driver.switchTo().window(handle);
      if ((await driver.getCurrentUrl()) === section) return handle;
    }
    return undefined;
  };

  const tabs = (await driver.getAllWindowHandles()).length;

  await driver.findElement(By.id("dbx-settings-button")).click();
  await driver.wait(
    async () => (await driver.getAllWindowHandles()).length === tabs + 1,
    10_000,
    "The options page was not opened.",
  );
  const opened = await optionsTab();
  expect(opened).toBeDefined();
  // At the section: its heading is at the top of the window, once the page
  // has drawn it and the section has risen into place.
  let place = "";
  await driver
    .wait(async () => {
      place = await driver.executeScript<string>(
        `const heading = document.getElementById("danbooru-nhanced");
         return JSON.stringify({
           top: heading?.getBoundingClientRect().top,
           scrollY,
           innerHeight,
           scrollHeight: document.documentElement.scrollHeight,
         });`,
      );
      const { top } = JSON.parse(place) as { top?: number };
      return top !== undefined && Math.abs(top) < 1;
    }, 10_000)
    .catch(() => {
      throw new Error(`The options page is not at the tool's section: ${place}`);
    });

  await driver.switchTo().window(danbooruTab);
  await driver.findElement(By.id("dbx-settings-button")).click();
  await driver.wait(
    async () => (await optionsTab()) === opened,
    10_000,
    "The options page was not shown again.",
  );
  expect(await driver.getAllWindowHandles()).toHaveLength(tabs + 1);
});
