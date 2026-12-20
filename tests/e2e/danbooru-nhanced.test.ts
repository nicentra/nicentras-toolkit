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

  await driver.findElement(By.id("dbx-settings-button")).click();
  await driver.wait(
    async () => (await driver.getAllWindowHandles()).length === 2,
    10_000,
    "The options page was not opened.",
  );
  const opened = await optionsTab();
  expect(opened).toBeDefined();

  await driver.switchTo().window(danbooruTab);
  await driver.findElement(By.id("dbx-settings-button")).click();
  await driver.wait(
    async () => (await optionsTab()) === opened,
    10_000,
    "The options page was not shown again.",
  );
  expect(await driver.getAllWindowHandles()).toHaveLength(2);
});
