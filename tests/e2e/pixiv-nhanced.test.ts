// Pixiv nHanced's share button (#80), on the stand-in pixiv's artwork page,
// signed in in the default store: a click copies the work's link, bookmarks
// it by pixiv's own request and follows its artist by pixiv's own Follow
// button; a second click takes the bookmark back, and leaves the follow.
// pixiv goes to another work without a load, and the button follows it.
import { By, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { PIXIV_OTHER_WORK, PIXIV_WORK } from "../../src/test/pixiv.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { contrastOf } from "./pages.ts";
import { PIXIV, type PixivServer, signInToPixiv, standInPixivServer } from "./pixiv.ts";

let toolkit: Toolkit;
let pixiv: PixivServer;

beforeAll(async () => {
  pixiv = standInPixivServer();
  toolkit = await startFirefox({ sites: { [PIXIV]: pixiv.listener } });
  // The owner is signed in to pixiv, outside containers.
  await signInToPixiv(toolkit);
});

afterAll(async () => {
  await toolkit?.quit();
});

/** Wait for the toast to say `words`, else say what it and the stand-in said. */
async function toastSays(driver: WebDriver, words: string) {
  try {
    await driver.wait(async () => {
      const toast = await driver.findElements(By.css(".pnx-toast"));
      return !!toast[0] && (await toast[0].getAttribute("textContent")) === words;
    }, 30_000);
  } catch (error) {
    const shown = await driver.executeScript(
      "return document.querySelector('.pnx-toast')?.textContent ?? 'no toast'",
    );
    throw new Error(
      `The toast said: ${String(shown)}; pixiv was told of ${JSON.stringify(pixiv.done)} (${JSON.stringify(pixiv.visited)})`,
      { cause: error },
    );
  }
}

/** Wait until the share button names what a click does as `words`. */
const labelled = (driver: WebDriver, words: string) =>
  driver.wait(
    until.elementLocated(By.css(`button.pnx-share-button[aria-label="${words}"]`)),
    10_000,
    `No share button says "${words}".`,
  );

it("shares a work on pixiv in one click, and takes the bookmark back in a second", async () => {
  const { driver } = toolkit;
  await driver.get(`https://${PIXIV}/en/artworks/${PIXIV_WORK.id}`);
  const button = await labelled(
    driver,
    `Copy the link, bookmark and follow ${PIXIV_WORK.userName}`,
  );
  // Right after pixiv's heart, in a block of its own, as pixiv lays out its bar.
  expect(
    await driver.executeScript(
      `const heart = document.querySelector("main section .gtm-main-bookmark");
       return heart?.parentElement?.nextElementSibling?.contains(arguments[0]) ?? false;`,
      button,
    ),
  ).toBe(true);
  expect(await button.getAttribute("aria-pressed")).toBe("false");

  await button.click();
  await toastSays(
    driver,
    `Copied the link, bookmarked and followed ${PIXIV_WORK.userName}.`,
  );
  expect(pixiv.done).toEqual([
    { action: "bookmark", id: PIXIV_WORK.id },
    { action: "follow", userId: PIXIV_WORK.userId },
  ]);
  expect(pixiv.refused).toEqual([]);
  // By pixiv's own heart, which pixiv draws as a bookmarked work's: a link, in its red.
  expect(
    await driver.executeScript(
      `const heart = document.querySelector("main section a[href*='bookmark_add.php']");
       return [heart?.parentElement?.nextElementSibling?.contains(arguments[0]),
         heart?.querySelector("path:last-child")?.getAttribute("fill")];`,
      button,
    ),
  ).toEqual([true, "#ff4060"]);
  await driver.wait(
    async () => (await button.getAttribute("aria-pressed")) === "true",
    5_000,
  );
  // pixiv's own Follow button, as pixiv draws an artist followed.
  expect(
    await driver
      .findElement(By.css(`button[data-gtm-user-id="${PIXIV_WORK.userId}"]`))
      .getAttribute("data-variant"),
  ).toBe("Default");

  await button.click();
  await toastSays(driver, "Took back the bookmark.");
  expect(pixiv.done.slice(2)).toEqual([{ action: "unbookmark", id: PIXIV_WORK.id }]);
  expect(pixiv.following).toContain(PIXIV_WORK.userId);
  await driver.wait(
    async () => (await button.getAttribute("aria-pressed")) === "false",
    5_000,
  );
});

it("follows the work pixiv shows as it goes to another without a load", async () => {
  const { driver } = toolkit;
  await driver.get(`https://${PIXIV}/en/artworks/${PIXIV_WORK.id}`);
  await labelled(driver, `Copy the link, bookmark and follow ${PIXIV_WORK.userName}`);
  // The page is not loaded again: what is set on it stays.
  await driver.executeScript("window.stayed = true;");

  await driver.findElement(By.linkText(PIXIV_OTHER_WORK.title)).click();

  const button = await labelled(
    driver,
    `Copy the link, bookmark and follow ${PIXIV_OTHER_WORK.userName}`,
  );
  expect(await driver.executeScript("return window.stayed === true")).toBe(true);
  expect(await driver.getCurrentUrl()).toBe(
    `https://${PIXIV}/en/artworks/${PIXIV_OTHER_WORK.id}`,
  );
  expect(await driver.findElements(By.css("button.pnx-share-button"))).toHaveLength(1);
  expect(await button.getAttribute("data-work")).toBe(String(PIXIV_OTHER_WORK.id));
});

it("says what was not done in a look of its own, which can be read", async () => {
  const { driver } = toolkit;
  await driver.get(`https://${PIXIV}/en/artworks/${PIXIV_OTHER_WORK.id}`);
  const button = await labelled(
    driver,
    `Copy the link, bookmark and follow ${PIXIV_OTHER_WORK.userName}`,
  );
  // pixiv is signed out meanwhile, and refuses what the page asks.
  await driver.manage().deleteAllCookies();
  try {
    await button.click();
    await toastSays(
      driver,
      `Copied the link. Not bookmarked: pixiv refused it. ${PIXIV_OTHER_WORK.userName} not followed: pixiv did not answer in time.`,
    );
    const toast = await driver.findElement(By.css(".pnx-toast.pnx-failed.pnx-show"));
    expect(await contrastOf(driver, toast)).toBeGreaterThanOrEqual(4.5);
  } finally {
    await signInToPixiv(toolkit);
  }
});
