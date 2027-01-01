// Pixiv nHanced's states: its page of the options page, with the link's
// address chosen; and on the stand-in pixiv, signed in, an artwork's page
// with the share button as it is, the same page once the button was clicked
// (pressed, pixiv's heart filled, with the toast saying what came of it), and
// once it was clicked and pixiv did not take the follow (the toast of what was
// not done, #97); and on its followed feed,
// the preview of a work of one image, of one of several with its strip, at
// one of them that is very tall, of one shared, once pixiv took the follow and
// once not (#97), and with the tags open; and
// of a work that pixiv has not answered for yet, of one whose picture is
// still to come, and of one that pixiv does not give; and that feed on a later
// visit (#108): the mark in the middle of a row, and at a row's end, in
// pixiv's dark theme, with nothing new and with more than a page new.
import { By, Key } from "selenium-webdriver";
import { PIXIV_FEED_PATH, PIXIV_WORK, pixivWorks } from "../../src/test/pixiv.ts";
import { PIXIV, signInToPixiv } from "../../tests/e2e/pixiv.ts";
import type { Scene, State } from "./scene.ts";

const tool = "pixiv-nhanced";
const BUTTON = By.css("button.pnx-share-button");

/** The artwork's page, signed in, with the share button drawn. */
async function artwork(scene: Scene): Promise<void> {
  await signInToPixiv(scene);
  await scene.driver.get(`https://${PIXIV}/en/artworks/${PIXIV_WORK.id}`);
  await scene.waitFor(BUTTON, "The share button");
}

/** Click the share button, and wait until it is through: pressed, with a toast that begins so. */
async function shareArtwork(scene: Scene, words: string): Promise<void> {
  const { driver } = scene;
  await driver.findElement(BUTTON).click();
  await scene.waitUntil(
    () =>
      driver.executeScript<boolean>(
        `return document.querySelector(".pnx-share-button")?.getAttribute("aria-pressed") === "true"
           && (document.querySelector(".pnx-toast")?.textContent ?? "").startsWith(arguments[0]);`,
        words,
      ),
    "The share",
    30_000,
  );
  // The pointer is moved off the button, which it would show turned.
  await driver
    .actions()
    .move({ origin: driver.findElement(By.css("main")), x: 0, y: 0 })
    .perform();
}

/** The preview of a work of the feed, signed in, as it opens. */
async function opened(scene: Scene, id: number): Promise<void> {
  const { driver } = scene;
  await signInToPixiv(scene);
  await driver.get(`https://${PIXIV}${PIXIV_FEED_PATH}`);
  await scene.waitFor(By.css("html.pnx-ui"), "The tool");
  await driver
    .actions()
    .move({ origin: driver.findElement(By.css(`a[href$="/${id}"] img`)) })
    .perform();
  await scene.waitFor(By.css(".pnx-lb.pnx-open"), "The preview");
}

/** The preview of a work of the feed, signed in, at its image `at`, loaded. */
async function preview(scene: Scene, id: number, at = 0): Promise<void> {
  const { driver } = scene;
  await opened(scene, id);
  await shown(scene, id, 0);
  if (!at) return;
  for (let step = 0; step < at; step++)
    await driver.actions().sendKeys(Key.ARROW_DOWN).perform();
  await shown(scene, id, at);
}

/** Wait until the preview shows the image, and its strip's thumbnails. */
const shown = (scene: Scene, id: number, at: number) =>
  scene.waitUntil(
    () =>
      scene.driver.executeScript<boolean>(
        `const open = document.querySelector(".pnx-lb.pnx-open");
         const media = open?.querySelector("img.pnx-lb-media.pnx-loaded");
         const thumbs = [...(open?.querySelectorAll(".pnx-lb-thumb img") ?? [])];
         return !!media?.src.includes(arguments[0]) &&
           thumbs.every((each) => each.complete && each.naturalWidth > 0);`,
        `/${id}_p${at}_`,
      ),
    `Image ${at + 1} of work ${id} in the preview`,
  );

/** Share the work the preview shows, and wait for the toast that begins so. */
async function sharePreviewed(scene: Scene, words: string): Promise<void> {
  await scene.driver.findElement(By.css(".pnx-lb-share")).click();
  await scene.waitUntil(
    () =>
      scene.driver.executeScript<boolean>(
        `return (document.querySelector(".pnx-toast")?.textContent ?? "").startsWith(arguments[0]);`,
        words,
      ),
    "The share",
    30_000,
  );
}

const HOUR = 60 * 60_000;

/** Yesterday at 21:40, as the mockup has it. */
function lastEvening(): number {
  const evening = new Date();
  evening.setDate(evening.getDate() - 1);
  return evening.setHours(21, 40, 0, 0);
}

/**
 * The feed of 60 works a page, signed in, `fresh` of them new since yesterday
 * evening, in pixiv's light page or its dark one.
 */
async function leftOff(scene: Scene, fresh: number, words: string, dark = false) {
  const works = pixivWorks(8_120, 120);
  const last = lastEvening();
  const began = last - HOUR / 2;
  scene.pixiv.feed = [works.slice(0, 60), works.slice(60)];
  scene.pixivFiles.works.push(...works);
  await signInToPixiv(scene);
  await scene.keep({
    "pixivNhanced.feed.visit": { began, last, before: null },
    ...Object.fromEntries(
      works.slice(fresh).map(({ id }) => [`pixivNhanced.feed.seen.${id}`, began]),
    ),
  });
  await scene.driver.get(`https://${PIXIV}${PIXIV_FEED_PATH}`);
  if (dark)
    await scene.driver.executeScript(
      "document.documentElement.dataset.theme = 'dark';",
    );
  await scene.waitFor(
    By.xpath(`//*[contains(@class, 'pnx-new')][.='${words}']`),
    `"${words}"`,
  );
  await scene.waitUntil(
    () =>
      scene.driver.executeScript<boolean>(
        "return [...document.images].every((image) => image.complete);",
      ),
    "The thumbnails",
  );
}

export const PIXIV_NHANCED_STATES: State[] = [
  {
    tool,
    name: "page",
    page: "options",
    reach: async (scene) => {
      await scene.driver.get(scene.page("options.html#pixiv-nhanced"));
      await scene.keep({ "pixivNhanced.linkHost": "www.phixiv.net" });
      await scene.driver.navigate().refresh();
      await scene.waitFor(
        By.xpath("//*[@role='combobox'][contains(., 'phixiv.net')]"),
        "The link's address chosen",
      );
    },
  },
  {
    tool,
    name: "left-off",
    page: "site",
    reach: (scene) => leftOff(scene, 8, "8 new since yesterday"),
  },
  {
    tool,
    name: "left-off-dark",
    page: "site",
    reach: (scene) => leftOff(scene, 8, "8 new since yesterday", true),
  },
  {
    tool,
    name: "left-off-row-end",
    page: "site",
    reach: (scene) => leftOff(scene, 11, "11 new since yesterday"),
  },
  {
    tool,
    name: "left-off-nothing-new",
    page: "site",
    reach: (scene) => leftOff(scene, 0, "Nothing new since yesterday at 21:40"),
  },
  {
    tool,
    name: "left-off-page-new",
    page: "site",
    reach: (scene) => leftOff(scene, 60, "More than 60 new"),
  },
  { tool, name: "artwork", page: "site", reach: artwork },
  {
    tool,
    name: "artwork-shared",
    page: "site",
    reach: async (scene) => {
      await artwork(scene);
      await shareArtwork(scene, "Copied the link, bookmarked and followed");
    },
  },
  {
    tool,
    name: "artwork-share-failed",
    page: "site",
    reach: async (scene) => {
      await artwork(scene);
      scene.pixiv.ignore.push("follow");
      await shareArtwork(scene, "Copied the link and bookmarked. ");
    },
  },
  { tool, name: "preview", page: "site", reach: (scene) => preview(scene, 9101) },
  {
    tool,
    name: "preview-images",
    page: "site",
    reach: (scene) => preview(scene, 9102),
  },
  {
    tool,
    name: "preview-tall",
    page: "site",
    reach: (scene) => preview(scene, 9102, 2),
  },
  {
    tool,
    name: "preview-long-title",
    page: "site",
    reach: (scene) => preview(scene, 9104),
  },
  {
    tool,
    name: "preview-shared",
    page: "site",
    reach: async (scene) => {
      await preview(scene, 9102, 1);
      await sharePreviewed(scene, "Copied the link, bookmarked");
    },
  },
  {
    tool,
    name: "preview-share-failed",
    page: "site",
    reach: async (scene) => {
      await preview(scene, 9102, 1);
      scene.pixiv.ignore.push("follow");
      await sharePreviewed(scene, "Copied the link and bookmarked. ");
    },
  },
  {
    tool,
    name: "preview-tags",
    page: "site",
    reach: async (scene) => {
      await preview(scene, 9102);
      await scene.driver.actions().sendKeys("t").perform();
      await scene.waitFor(By.css(".pnx-lb-tags:not([hidden])"), "The tags");
    },
  },
  {
    tool,
    name: "preview-loading",
    page: "site",
    reach: async (scene) => {
      scene.pixiv.unanswered = (path) => path.startsWith("/ajax/illust/9102");
      await opened(scene, 9102);
      await scene.waitFor(
        By.css(".pnx-lb-frame .pnx-lb-placeholder[src]"),
        "The thumbnail alone",
      );
    },
  },
  {
    tool,
    name: "preview-loading-picture",
    page: "site",
    reach: async (scene) => {
      scene.pixivFiles.unanswered = (path) => path.endsWith("/9102_p0_master1200.jpg");
      await opened(scene, 9102);
      await scene.waitFor(By.css(".pnx-lb-thumb img[src]"), "The strip");
    },
  },
  {
    tool,
    name: "preview-failed",
    page: "site",
    reach: async (scene) => {
      const { answer } = scene.pixiv;
      scene.pixiv.answer = (request) =>
        request.path.startsWith("/ajax/illust/9102")
          ? { status: 404, type: "text/plain", body: "Not Found" }
          : answer(request);
      await opened(scene, 9102);
      await scene.waitFor(By.css(".pnx-lb-frame.pnx-failed"), "The failure");
    },
  },
];
