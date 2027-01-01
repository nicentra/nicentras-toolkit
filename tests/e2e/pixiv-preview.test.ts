// Pixiv nHanced's preview (#95) in a real Firefox, on the stand-in pixiv's
// followed feed and its picture server, which refuses what does not come from
// a page of pixiv's: opened by hovering, through a work of several images and
// on, each picture asked for once though it was loaded ahead, from page to
// page without a load, a ugoira played from its zip, and a
// work bookmarked by pixiv's own heart and shared, with its artist followed
// through the work's page in the background script's hidden tab.
import { By, Key, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { PIXIV_FEED, PIXIV_FEED_PATH } from "../../src/test/pixiv.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { showsTool } from "./pages.ts";
import {
  PIXIV,
  PIXIV_FILES,
  type PixivFileServer,
  type PixivServer,
  signInToPixiv,
  standInPixivFiles,
  standInPixivServer,
} from "./pixiv.ts";

declare module "selenium-webdriver" {
  interface Actions {
    /** Turn the wheel over `origin`: selenium-webdriver has it, its types have not. */
    scroll(x: number, y: number, by: number, down: number, origin: WebElement): Actions;
  }
}

let toolkit: Toolkit;
let pixiv: PixivServer;
let files: PixivFileServer;

beforeAll(async () => {
  pixiv = standInPixivServer();
  files = standInPixivFiles();
  toolkit = await startFirefox({
    sites: { [PIXIV]: pixiv.listener, [PIXIV_FILES]: files.answer },
  });
  await signInToPixiv(toolkit);
});

afterAll(async () => {
  await toolkit?.quit();
});

/** Open the feed anew, the pointer on none of its thumbnails. */
async function openFeed(driver: WebDriver) {
  await driver.get(`https://${PIXIV}${PIXIV_FEED_PATH}`);
  // The tool is there once its class is: what is hovered before is not heard.
  await driver.wait(until.elementLocated(By.css("html.pnx-ui")), 10_000);
}

/** Rest the pointer on a work's thumbnail. */
async function hover(driver: WebDriver, id: number) {
  const link = await driver.findElement(
    By.css(`a[data-ga4-label="thumbnail_link"][href$="/${id}"] img`),
  );
  await driver.actions().move({ origin: link }).perform();
}

const press = (driver: WebDriver, key: string) =>
  driver.actions().sendKeys(key).perform();

/**
 * What the preview shows, once it is there: the picture's file, its frame's
 * width to its height and how far right of the window's middle it stands,
 * and the bar.
 */
type Seen = { file: string; ratio: number; off: number; bar: string };

const seen = (driver: WebDriver) =>
  driver.executeScript<Seen | null>(
    `const open = document.querySelector(".pnx-lb.pnx-open");
     const media = [...(open?.querySelectorAll("img.pnx-lb-media.pnx-loaded") ?? [])].at(-1);
     if (!media) return null;
     const { left, width, height } = media.parentElement.getBoundingClientRect();
     return {
       file: media.src.split("/").at(-1),
       ratio: width / height,
       off: left + width / 2 - document.documentElement.clientWidth / 2,
       bar: open.querySelector(".pnx-lb-bar").innerText.replace(/\\s+/g, " "),
     };`,
  );

/** Wait until the preview shows `file`, loaded. */
async function shows(driver: WebDriver, file: string): Promise<Seen> {
  let last: Seen | null = null;
  try {
    await driver.wait(async () => {
      last = await seen(driver);
      return last?.file === file;
    }, 15_000);
  } catch (error) {
    throw new Error(
      `The preview shows ${JSON.stringify(last)}, not ${file}; refused: ${JSON.stringify(files.refused)}; asked: ${JSON.stringify(files.asked)}`,
      { cause: error },
    );
  }
  return last as unknown as Seen;
}

/** The name of an image's file: a ugoira's has no number, as pixiv's. */
const regular = (id: number, page = 0) =>
  `${id}${id === 9103 ? "" : `_p${page}`}_master1200.jpg`;

it("opens on hovering, and goes through a work's images and on with ↓ and the wheel", async () => {
  const { driver } = toolkit;
  await openFeed(driver);
  files.asked.length = 0;
  const hovered = Date.now();
  await hover(driver, 9101);
  const first = await shows(driver, regular(9101));
  // The default delay is a second.
  expect(Date.now() - hovered).toBeGreaterThanOrEqual(1000);
  expect(first.bar).toContain("1 / 4 Page 1 Morning over the made-up hills");
  // In the image's own proportions, within the window.
  expect(first.ratio).toBeCloseTo(1.6, 1);

  // → is the next work, ↓ its next image, as is the strip's arrow; a notch of
  // the wheel is one more.
  await press(driver, Key.ARROW_RIGHT);
  const harbour = await shows(driver, regular(9102));
  // The strip beside a picture does not move it: it stands in the middle as the one before.
  expect(Math.abs(first.off)).toBeLessThanOrEqual(1);
  expect(Math.abs(harbour.off)).toBeLessThanOrEqual(1);
  await driver.findElement(By.css('[aria-label="Next image (↓)"]')).click();
  await shows(driver, regular(9102, 1));
  const strip = await driver.findElement(By.css(".pnx-lb-strip"));
  expect(await strip.findElements(By.css("button"))).toHaveLength(5);
  const stage = await driver.findElement(By.css(".pnx-lb-stage"));
  await driver.actions().scroll(0, 0, 0, 120, stage).perform();
  const tall = await shows(driver, regular(9102, 2));
  expect(tall.bar).toContain("800×6000 3 / 5");
  expect(tall.ratio).toBeCloseTo(800 / 6000, 1);
  await press(driver, Key.ARROW_DOWN);
  await shows(driver, regular(9102, 3));
  await press(driver, Key.ARROW_DOWN);
  await shows(driver, regular(9102, 4));
  await press(driver, Key.ARROW_DOWN);
  await shows(driver, regular(9103));

  // The picture server took every request for one of a page of pixiv's, and
  // none came twice, though each picture was loaded ahead and then shown.
  expect(files.refused).toEqual([]);
  const pictures = files.asked.filter((path) => path.includes("master1200"));
  expect(pictures).toContainEqual(expect.stringContaining(regular(9102, 4)));
  expect(pictures).toEqual([...new Set(pictures)]);
  await press(driver, Key.ESCAPE);
  expect(await driver.findElements(By.css(".pnx-lb.pnx-open"))).toHaveLength(0);
});

it("plays a ugoira from its zip, which Space pauses", async () => {
  const { driver } = toolkit;
  await openFeed(driver);
  await hover(driver, 9103);
  const canvas = await driver.wait(
    until.elementLocated(By.css(".pnx-lb.pnx-open canvas.pnx-lb-media.pnx-loaded")),
    15_000,
    `The ugoira does not play; asked: ${JSON.stringify(files.asked)}`,
  );
  /** Which of the frames is drawn, by where the sun stands. */
  const frame = () =>
    driver.executeScript<number>(
      `const context = arguments[0].getContext("2d");
       const { width, height } = context.canvas;
       return [1, 2, 3, 4].findIndex((at) =>
         context.getImageData(width * at / 5, height * 0.3, 1, 1).data[0] > 240);`,
      canvas,
    );
  const drawn = new Set<number>();
  await driver.wait(
    async () => {
      drawn.add(await frame());
      return drawn.size >= 3;
    },
    10_000,
    "The ugoira stands still.",
  );
  expect(drawn).not.toContain(-1);

  await press(driver, Key.SPACE);
  await driver.wait(
    until.elementLocated(
      By.xpath("//*[contains(@class, 'pnx-lb-bar')]//button[.='Play']"),
    ),
    5_000,
  );
  const paused = await frame();
  await driver.sleep(300);
  expect(await frame()).toBe(paused);
});

it("goes on to the next page of the feed without a load, and stays open", async () => {
  const { driver } = toolkit;
  await openFeed(driver);
  await driver.executeScript("window.stayed = true;");
  await hover(driver, 9104);
  await shows(driver, regular(9104));

  await press(driver, Key.ARROW_RIGHT);
  const first = await shows(driver, regular(9201));
  expect(first.bar).toContain("1 / 2 Page 2");
  expect(await driver.getCurrentUrl()).toBe(`https://${PIXIV}${PIXIV_FEED_PATH}?p=2`);
  expect(await driver.executeScript("return window.stayed === true")).toBe(true);

  // The browser's Back is pixiv's: it goes to the page before, and the preview closes.
  await driver.navigate().back();
  await driver.wait(
    async () =>
      (await driver.findElements(By.css(".pnx-lb.pnx-open"))).length === 0 &&
      (await driver.findElements(By.css('a[href$="/artworks/9101"]'))).length > 0,
    10_000,
    "The preview did not close on Back.",
  );
});

it("bookmarks by pixiv's own heart, and shares with E, following the artist in the hidden tab", async () => {
  const { driver } = toolkit;
  const [, harbour] = PIXIV_FEED[0] ?? [];
  await openFeed(driver);
  await hover(driver, 9101);
  await shows(driver, regular(9101));
  await press(driver, "f");
  // pixiv's heart of the work in the list behind is red once pixiv took it.
  await driver.wait(
    async () =>
      (await driver.executeScript(
        `return getComputedStyle(document.querySelector('button[data-work="9101"] svg')).color`,
      )) === "rgb(255, 64, 96)",
    10_000,
    `pixiv's heart is not red; pixiv was told of ${JSON.stringify(pixiv.done)}`,
  );
  expect(pixiv.done).toEqual([{ action: "bookmark", id: 9101 }]);

  await press(driver, "d");
  await shows(driver, regular(9102));
  const share = await driver.findElement(By.css(".pnx-lb-share"));
  expect(await share.getAttribute("aria-label")).toBe(
    `Copy the link, bookmark and follow ${harbour?.userName} (E)`,
  );
  // From its fourth image, whose link both the copy button and E give.
  for (const page of [1, 2, 3]) {
    await press(driver, "s");
    await shows(driver, regular(9102, page));
  }
  const fourth = "https://www.pixiv.net/artworks/9102#4";
  await toolkit.takeClipboard();
  await driver.findElement(By.css(".pnx-lb-copy")).click();
  await driver.wait(
    until.elementLocated(By.css('.pnx-lb-copy[title="Copied"]')),
    5_000,
    "The link was not copied.",
  );
  expect(await toolkit.takeClipboard()).toBe(fourth);
  await press(driver, "e");
  let said: string[] = [];
  await driver
    .wait(async () => {
      said = await driver.executeScript<string[]>(
        `return [...document.querySelectorAll(".pnx-toast")].map((toast) => toast.textContent)`,
      );
      return said.includes(
        `Copied the link to image 4, bookmarked, and followed ${harbour?.userName}.`,
      );
    }, 30_000)
    .catch((error: unknown) => {
      throw new Error(
        `The toasts said ${JSON.stringify(said)}; pixiv was told of ${JSON.stringify(pixiv.done)} (${JSON.stringify(pixiv.visited)})`,
        { cause: error },
      );
    });
  expect(pixiv.done.slice(1)).toEqual([
    { action: "bookmark", id: 9102 },
    { action: "follow", userId: harbour?.userId },
  ]);
  expect(pixiv.refused).toEqual([]);
  expect(await share.getAttribute("aria-pressed")).toBe("true");
  // The key press alone put the link on the clipboard.
  expect(await toolkit.takeClipboard()).toBe(fourth);
  // The preview stayed, and the tab strip shows the feed alone.
  await shows(driver, regular(9102, 3));
  expect(await toolkit.shownTabs()).toEqual([`https://${PIXIV}${PIXIV_FEED_PATH}`]);
  await press(driver, "a");
  await shows(driver, regular(9101));
});

it("opens its settings from the gear in its bar, in one tab, which it brings back to them", async () => {
  const { driver } = toolkit;
  await openFeed(driver);
  // Another thumbnail than the last test's, which the pointer rests on still.
  await hover(driver, 9102);
  await shows(driver, regular(9102));
  const feed = await driver.getWindowHandle();
  const tabs = await driver.getAllWindowHandles();
  const gear = () =>
    driver.findElement(By.css('.pnx-lb.pnx-open [aria-label="Preview settings"]'));
  /** Wait for the tab the gear opened to show the preview's group, below the bar of the page's search. */
  const showsGroup = async () => {
    await showsTool(driver, "Pixiv nHanced");
    await driver.wait(
      async () =>
        (await driver.executeScript<boolean>(
          `const group = document.getElementById("pixiv-nhanced/preview");
           const top = group?.getBoundingClientRect().top ?? -1;
           return location.hash === "#pixiv-nhanced/preview" && top >= 0 && top < innerHeight / 2;`,
        )) ?? false,
      10_000,
      "The options page does not show the preview's group.",
    );
  };

  // A script of the page clicks it, which is no click of the owner's.
  await driver.executeScript("arguments[0].click()", await gear());
  await gear().click();
  await driver.wait(
    async () => (await driver.getAllWindowHandles()).length > tabs.length,
    10_000,
    "The options page was not opened.",
  );
  const opened = (await driver.getAllWindowHandles()).filter(
    (handle) => !tabs.includes(handle),
  );
  expect(opened).toHaveLength(1);
  await driver.switchTo().window(opened[0] as string);
  await showsGroup();

  // Another tool's page there, and the gear brings it back, without a load.
  await driver.findElement(By.css('a[href="#media-toolkit"]')).click();
  await showsTool(driver, "Media Toolkit");
  await driver.executeScript("window.loadedOnce = true;");
  await driver.switchTo().window(feed);
  await gear().click();
  await driver.switchTo().window(opened[0] as string);
  await showsGroup();
  expect(await driver.executeScript("return window.loadedOnce === true;")).toBe(true);
  expect(await driver.getAllWindowHandles()).toHaveLength(tabs.length + 1);
  await driver.close();
  await driver.switchTo().window(feed);
});
