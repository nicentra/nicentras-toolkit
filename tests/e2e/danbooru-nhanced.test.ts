import { By, Key, until } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  DANBOORU,
  type DanbooruStandIn,
  openDanbooru,
  standInDanbooru,
} from "./danbooru.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { showsTool } from "./pages.ts";

let toolkit: Toolkit;
let danbooru: DanbooruStandIn;

beforeAll(async () => {
  danbooru = standInDanbooru();
  toolkit = await startFirefox({ sites: { [DANBOORU]: danbooru.answer } });
});

afterAll(async () => {
  await toolkit?.quit();
});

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
  await driver.get(toolkit.page("options.html#danbooru-nhanced"));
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

it("opens the tool's page of the options page from the gear, in one tab, which it brings back to the tool", async () => {
  const { driver } = toolkit;
  await openDanbooru(driver, "/posts");
  const danbooruTab = await driver.getWindowHandle();
  const toolPage = `${toolkit.page("options.html")}#danbooru-nhanced`;

  const optionsTab = async () => {
    for (const handle of await driver.getAllWindowHandles()) {
      await driver.switchTo().window(handle);
      if ((await driver.getCurrentUrl()) === toolPage) return handle;
    }
    return undefined;
  };

  const tabs = (await driver.getAllWindowHandles()).length;

  // Drawn after the bar, once the page has read what the other tools keep.
  await driver.wait(until.elementLocated(By.id("dbx-settings-button")), 10_000).click();
  await driver.wait(
    async () => (await driver.getAllWindowHandles()).length === tabs + 1,
    10_000,
    "The options page was not opened.",
  );
  const opened = await optionsTab();
  expect(opened).toBeDefined();
  await showsTool(driver, "Danbooru nHanced");

  // The owner goes on to another tool's page in that tab, which the gear
  // brings back to the tool without loading the page again.
  await driver.findElement(By.css('a[href="#media-toolkit"]')).click();
  await showsTool(driver, "Media Toolkit");
  await driver.executeScript("window.loadedOnce = true;");

  await driver.switchTo().window(danbooruTab);
  await driver.findElement(By.id("dbx-settings-button")).click();
  await driver.wait(
    async () => (await optionsTab()) === opened,
    10_000,
    "The options page was not shown again.",
  );
  await showsTool(driver, "Danbooru nHanced");
  expect(await driver.executeScript("return window.loadedOnce === true;")).toBe(true);
  expect(await driver.getAllWindowHandles()).toHaveLength(tabs + 1);
});

it("folds a group of the tool's page with the keys, and keeps it folded on the next visit", async () => {
  const { driver } = toolkit;
  await driver.get(toolkit.page("options.html#danbooru-nhanced"));
  const heading = (expanded: boolean) =>
    By.xpath(
      `//button[@aria-expanded='${expanded}'][normalize-space()='Saved searches']`,
    );
  const unfolded = await driver.wait(until.elementLocated(heading(true)), 10_000);

  await unfolded.sendKeys(Key.ENTER);
  await driver.wait(
    until.elementLocated(heading(false)),
    5_000,
    "Enter did not fold the group.",
  );

  await driver.navigate().refresh();
  const folded = await driver.wait(
    until.elementLocated(heading(false)),
    10_000,
    "The group is not folded on the next visit.",
  );
  expect(
    await driver
      .findElement(By.xpath("//button[normalize-space()='Add a saved search']"))
      .isDisplayed(),
  ).toBe(false);

  await folded.sendKeys(Key.SPACE);
  await driver.wait(
    until.elementLocated(heading(true)),
    5_000,
    "Space did not unfold the group.",
  );
});
