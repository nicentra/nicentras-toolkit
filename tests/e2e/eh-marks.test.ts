// The marks before the galleries' titles (#105), in the stand-in E-Hentai's
// list: a torrent sent to a stand-in Transmission marks its gallery at once,
// in another tab too, and after a reload; a stand-in LANraragi set on the
// options page marks what it has and what is newer, and opens an archive by a
// click, its address nowhere in the site's page; and in each of the list's
// views a mark that comes moves no row and lies over nothing of its own row.
import { By, Key, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  FIRST,
  GALLERIES,
  GALLERY,
  LIST_VIEWS,
  UPDATED,
} from "../../src/test/e-hentai.ts";
import { archiveId } from "../../src/test/lanraragi.ts";
import {
  type EHentaiStandIn,
  EHENTAI,
  standInEHentai,
  TRACKER_COOKIE,
} from "./e-hentai.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { field, inExtension, type } from "./pages.ts";
import {
  type LanraragiServer,
  standInLanraragi,
  standInTransmission,
  type TransmissionServer,
} from "./stand-ins.ts";

const DAY = 86_400_000;
const KEY = "a made up key";

let toolkit: Toolkit;
let transmission: TransmissionServer;
let lanraragi: LanraragiServer;
let ehentai: EHentaiStandIn;
/** A tab of the extension's own, which keeps what a test says is kept. */
let own: string;

beforeAll(async () => {
  transmission = await standInTransmission();
  lanraragi = await standInLanraragi({ apiKey: KEY });
  ehentai = standInEHentai();
  toolkit = await startFirefox({ sites: ehentai.sites });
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
  await lanraragi?.close();
});

/** Run `body` in the extension's own tab, and come back to the one that is open. */
async function kept(driver: WebDriver, body: string, ...args: unknown[]) {
  const tab = await driver.getWindowHandle();
  await driver.switchTo().window(own);
  await inExtension(driver, body, ...args);
  await driver.switchTo().window(tab);
}

const forget = `await browser.storage.local.remove(
  (await browser.storage.local.getKeys()).filter((key) => key.startsWith("ehNhanced.")),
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

/** Every mark of the page, in its order. */
const wordsOfMarks = (driver: WebDriver) =>
  driver.executeScript<string[]>(
    `return [...document.querySelectorAll(".nexh-mark")].map((mark) => mark.textContent);`,
  );

const marksSay = (driver: WebDriver, words: string[]) =>
  driver.wait(
    async () => JSON.stringify(await wordsOfMarks(driver)) === JSON.stringify(words),
    20_000,
    `The marks did not say ${words.join(", ")}.`,
  );

it("marks what a LANraragi set on the options page has, and opens it by a click, its address never in the page", async () => {
  const { driver } = toolkit;
  await kept(driver, forget);
  const list = await open(driver, `https://${EHENTAI}/`);
  await open(driver, toolkit.page("options.html#eh-nhanced/lanraragi"));
  await driver.wait(
    until.elementLocated(By.xpath("//label[normalize-space()='Address']")),
    10_000,
  );
  await type(driver, field(driver, "Address"), lanraragi.url);
  await type(driver, field(driver, "API key"), KEY);
  await (await field(driver, "API key")).sendKeys(Key.TAB);
  await driver
    .findElement(
      By.xpath(
        "//label[normalize-space()='API key']/following::button[normalize-space()='Test connection'][1]",
      ),
    )
    .click();
  await driver.wait(
    until.elementLocated(
      By.xpath(
        "//span[normalize-space()='Connected to LANraragi: it has 4 archives, and the gallery of 2 can be told.']",
      ),
    ),
    10_000,
  );
  await driver.close();

  // The list that was open already hears of it.
  await driver.switchTo().window(list);
  await marksSay(driver, ["In your library", "Newer than yours"]);
  await driver.navigate().refresh();
  await marksSay(driver, ["In your library", "Newer than yours"]);

  // The site's API was told numbers and tokens, and LANraragi its key alone.
  const gdata = ehentai.asked
    .map(({ body }) => body)
    .filter((body) => body.includes("gdata"));
  expect(gdata.join()).toContain(FIRST.token);
  expect(gdata.join()).not.toContain(lanraragi.url);
  expect(lanraragi.arrived[0]).toEqual({
    path: "/api/archives",
    authorization: `Bearer ${btoa(KEY)}`,
  });

  const html = await driver.executeScript<string>(
    "return document.documentElement.outerHTML;",
  );
  const port = new URL(lanraragi.url).port;
  for (const secret of [port, "127.0.0.1", KEY, btoa(KEY), archiveId(1)])
    expect(html).not.toContain(secret);

  const before = await driver.getAllWindowHandles();
  await driver.findElement(By.css("button.nexh-mark-have")).click();
  const opened = await driver.wait(
    async () =>
      (await driver.getAllWindowHandles()).find((tab) => !before.includes(tab)) ??
      false,
    10_000,
    "The archive was not opened.",
  );
  await driver.switchTo().window(String(opened));
  await driver.wait(
    until.urlIs(`${lanraragi.url}/reader?id=${archiveId(1)}`),
    10_000,
    "The tab is not the archive's.",
  );
  await driver.close();

  await driver.switchTo().window(list);
  await driver.get(`https://${EHENTAI}/g/${UPDATED.gid}/${UPDATED.token}/`);
  await marksSay(driver, ["Newer than yours: you have the version of 2026-08-02"]);
  await driver.close();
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

        await kept(driver, "await browser.storage.local.set(args[0]);", {
          ...Object.fromEntries(
            GALLERIES.map(({ gid }) => [
              `ehNhanced.sent.${gid}`,
              { at: Date.now() - DAY },
            ]),
          ),
          // One that is in the library, and one that is newer than what is there.
          "ehNhanced.library": {
            at: Date.now(),
            total: 2,
            told: 2,
            archives: [GALLERY, FIRST].map(({ gid, token }, at) => ({
              gid: String(gid),
              token,
              id: archiveId(at),
            })),
          },
          [`ehNhanced.version.${UPDATED.gid}`]: {
            first: String(FIRST.gid),
            posted: null,
            at: Date.now(),
          },
        });

        await marksSay(driver, [
          "In your library",
          "Newer than yours",
          "Sent yesterday",
          "Sent yesterday",
          "Sent yesterday",
        ]);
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
