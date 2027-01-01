// The marks before the galleries' titles (#105), in the stand-in E-Hentai's
// list: a torrent sent to a stand-in Transmission marks its gallery at once,
// in another tab too, and after a reload; and in each of the list's views a
// mark that comes moves no row and lies over nothing of its own row.
import { By, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { GALLERIES, LIST_VIEWS, UPDATED } from "../../src/test/e-hentai.ts";
import { EHENTAI, standInEHentai, TRACKER_COOKIE } from "./e-hentai.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { inExtension } from "./pages.ts";
import { standInTransmission, type TransmissionServer } from "./stand-ins.ts";

const DAY = 86_400_000;

let toolkit: Toolkit;
let transmission: TransmissionServer;
/** A tab of the extension's own, which keeps what a test says is kept. */
let own: string;

beforeAll(async () => {
  transmission = await standInTransmission();
  toolkit = await startFirefox({ sites: standInEHentai().sites });
  const { driver } = toolkit;
  await driver.get(toolkit.page("popup.html"));
  await inExtension(
    driver,
    `await browser.cookies.set({
       url: "https://ehtracker.org/", name: args[0], value: args[1],
       secure: true, storeId: "firefox-default",
     });`,
    TRACKER_COOKIE.name,
    TRACKER_COOKIE.value,
  );
  own = await driver.getWindowHandle();
});

afterAll(async () => {
  await toolkit?.quit();
  await transmission?.close();
});

/** Run `body` in the extension's own tab, and come back to the one that is open. */
async function kept(driver: WebDriver, body: string, ...args: unknown[]) {
  const tab = await driver.getWindowHandle();
  await driver.switchTo().window(own);
  await inExtension(driver, body, ...args);
  await driver.switchTo().window(tab);
}

const forget = `await browser.storage.local.remove(
  (await browser.storage.local.getKeys()).filter((key) => key.startsWith("ehNhanced.sent.")),
);`;

/** Open `address` in a tab of its own. */
async function open(driver: WebDriver, address: string): Promise<string> {
  await driver.switchTo().newWindow("tab");
  await driver.get(address);
  return driver.getWindowHandle();
}

/** What the mark before the title of the updated gallery says, once there is one. */
const markOfUpdated = async (driver: WebDriver) =>
  (
    await driver.wait(
      until.elementLocated(
        By.xpath(
          `//a[contains(@href, '/g/${UPDATED.gid}/')]/preceding-sibling::*[contains(@class, 'nexh-mark')]`,
        ),
      ),
      20_000,
      "The gallery that was sent has no mark.",
    )
  ).getText();

it("marks a gallery once its torrent is sent, in another tab too, and after a reload", async () => {
  const { driver } = toolkit;
  await kept(driver, forget);
  await kept(
    driver,
    `await browser.storage.local.set({ "ehNhanced.transmission": { url: args[0] } });`,
    transmission.rpc,
  );
  const other = await open(driver, `https://${EHENTAI}/`);
  const list = await open(driver, `https://${EHENTAI}/`);
  const button = await driver.wait(
    until.elementLocated(
      By.css(`.nexh-send[aria-label="Send ${UPDATED.title} to Transmission"]`),
    ),
    10_000,
  );
  expect(await driver.findElements(By.css(".nexh-mark"))).toEqual([]);

  await button.click();

  expect(await markOfUpdated(driver)).toBe("Sent today");
  await driver.switchTo().window(other);
  expect(await markOfUpdated(driver)).toBe("Sent today");
  await driver.navigate().refresh();
  expect(await markOfUpdated(driver)).toBe("Sent today");
  expect(await driver.findElements(By.css(".nexh-mark"))).toHaveLength(1);
  for (const tab of [other, list]) {
    await driver.switchTo().window(tab);
    await driver.close();
  }
  await driver.switchTo().window(own);
});

/** Where each row stands, and how high it is. */
const rowsOf = (driver: WebDriver) =>
  driver.executeScript<number[][]>(
    `return [...document.querySelectorAll(".itg tr, .gl1t")].map((row) => {
       const { top, height } = row.getBoundingClientRect();
       return [top, height];
     });`,
  );

/** Each mark: what of its row it lies over, whether the pointer reaches it, and whether the title's first words follow it. */
const marksOf = (driver: WebDriver) =>
  driver.executeScript<{ over: string[]; reached: boolean; follows: boolean }[]>(
    `return [...document.querySelectorAll(".nexh-mark")].map((mark) => {
       mark.scrollIntoView({ block: "center" });
       const box = mark.getBoundingClientRect();
       const meets = (other) =>
         other.left < box.right && box.left < other.right &&
         other.top < box.bottom - 1 && box.top + 1 < other.bottom;
       const row = mark.closest("tr, .gl1t");
       const words = document.createRange();
       const rects = (one) => { words.selectNodeContents(one); return [...words.getClientRects()]; };
       const [first] = rects(row.querySelector(".glink"));
       return {
         over: [...row.querySelectorAll(".glink, .gt, .gtl, .ir, .nexh-send, .cn, .cs, img, a[href*='/uploader/']")]
           .filter((one) => (one.firstChild ? rects(one) : [one.getBoundingClientRect()]).some(meets))
           .map((one) => one.className + " " + one.textContent),
         reached: mark.contains(document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2)),
         follows: Math.abs(first.left - box.right - 8) < 2 && first.top < box.bottom && box.top < first.bottom,
       };
     });`,
  );

it("moves no row of any view for a mark that comes, and lays it over nothing of the row", async () => {
  const { driver } = toolkit;
  const window = driver.manage().window();
  const size = await window.getRect();
  try {
    for (const width of [1280, 900])
      for (const view of LIST_VIEWS) {
        await window.setRect({ width, height: 900 });
        await kept(driver, forget);
        const tab = await open(driver, `https://${EHENTAI}/?inline_set=dm_${view}`);
        await driver.wait(until.elementLocated(By.id("nexh_gear")), 10_000);
        const rows = await rowsOf(driver);

        await kept(
          driver,
          "await browser.storage.local.set(args[0]);",
          Object.fromEntries(
            GALLERIES.map(({ gid }, at) => [
              `ehNhanced.sent.${gid}`,
              { at: Date.now() - at * 9 * DAY },
            ]),
          ),
        );

        await driver.wait(
          async () =>
            (await driver.findElements(By.css(".nexh-mark"))).length ===
            GALLERIES.length,
          10_000,
          "The marks did not come.",
        );
        // The view is said with what is wrong in it.
        expect({ width, view, rows: await rowsOf(driver) }).toEqual({
          width,
          view,
          rows,
        });
        for (const found of await marksOf(driver))
          expect({ width, view, ...found }).toEqual({
            width,
            view,
            over: [],
            reached: true,
            follows: true,
          });
        await driver.switchTo().window(tab);
        await driver.close();
        await driver.switchTo().window(own);
      }
  } finally {
    await window.setRect(size);
  }
});
