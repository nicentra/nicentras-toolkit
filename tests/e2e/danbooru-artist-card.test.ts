// The card of the artist in Danbooru nHanced's preview (#110), in a real
// Firefox: by the pointer and by C, and the artist's search saved from it.
import { By, Key, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  CDN,
  DANBOORU,
  type DanbooruStandIn,
  openDanbooru,
  standInCdn,
  standInDanbooru,
} from "./danbooru.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";

let toolkit: Toolkit;
let danbooru: DanbooruStandIn;

beforeAll(async () => {
  danbooru = standInDanbooru();
  toolkit = await startFirefox({
    sites: { [DANBOORU]: danbooru.answer, [CDN]: standInCdn().answer },
  });
});

afterAll(async () => {
  await toolkit?.quit();
});

const CARD = By.css(".dbx-lb.dbx-open .dbx-lb-card:not([hidden])");
const NAME = By.css(".dbx-lb.dbx-open .dbx-lb-artists a");

const press = (driver: WebDriver, key: string) =>
  driver.actions().sendKeys(key).perform();

/** Open the preview at the first post, its artist's name in the bar. */
async function preview(driver: WebDriver) {
  await openDanbooru(driver, "/posts?tags=red_scarf");
  const link = await driver.findElement(By.css("#post_1001 a.post-preview-link"));
  await driver.actions().move({ origin: link }).perform();
  return driver.wait(until.elementLocated(NAME), 10_000, "The preview did not open.");
}

/** Wait until the card has what Danbooru answered. */
const filled = (driver: WebDriver) =>
  driver.wait(
    until.elementLocated(
      By.xpath(
        "//*[contains(@class, 'dbx-lb-card')]//a[contains(., 'All 1,445 posts')]",
      ),
    ),
    10_000,
    "The card does not say how many posts there are.",
  );

const closed = (driver: WebDriver, why: string) =>
  driver.wait(async () => (await driver.findElements(CARD)).length === 0, 10_000, why);

it("opens over the artist's name under the pointer, which can go to its links", async () => {
  const { driver } = toolkit;
  const name = await preview(driver);

  await driver.actions().move({ origin: name }).perform();
  const posts = await filled(driver);
  const card = await driver.findElement(CARD);
  const [at, over] = [await card.getRect(), await name.getRect()];
  expect(at.width).toBe(400);
  expect(at.y + at.height).toBeLessThanOrEqual(over.y);

  // Through the gap to the card, which stays open under the pointer.
  await driver.actions().move({ origin: posts }).perform();
  await driver.sleep(500);
  expect(await driver.findElements(CARD)).toHaveLength(1);
  const twitter = await card.findElement(By.linkText("@made_up_artist"));
  expect(await twitter.getAttribute("href")).toBe("https://x.com/made_up_artist");

  // The next post comes under a pointer that rests on the name.
  await driver.actions().move({ origin: name }).perform();
  await press(driver, Key.ARROW_RIGHT);
  await closed(driver, "The card stayed open as another post came.");
  await driver.sleep(300);
  expect(await driver.findElements(CARD)).toHaveLength(0);
});

it("is pinned by C, and saves the artist's search in a dialog that has its keys to itself", async () => {
  const { driver } = toolkit;
  await preview(driver);

  await press(driver, "c");
  await filled(driver);
  await driver
    .findElement(CARD)
    .findElement(By.xpath(".//button[contains(., 'Save this search')]"))
    .click();
  await driver.wait(until.elementLocated(By.css("dialog.dbx-dialog[open]")), 10_000);
  // Each of them does something in the preview.
  await press(driver, "faced");
  await press(driver, Key.ENTER);

  await driver.wait(
    until.elementLocated(
      By.xpath("//*[contains(@class, 'dbx-lb-card')]//span[text()='Saved as “faced”']"),
    ),
    10_000,
    "The card does not say that the search is saved.",
  );
  expect(danbooru.api.favorites.size).toBe(0);
  expect(await driver.findElement(By.css(".dbx-lb-counter")).getText()).toBe("1 / 3");

  await press(driver, Key.ESCAPE);
  await closed(driver, "Escape did not close the card.");
  expect(await driver.findElements(By.css(".dbx-lb.dbx-open"))).toHaveLength(1);
});
