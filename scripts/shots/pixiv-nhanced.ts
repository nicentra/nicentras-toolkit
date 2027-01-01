// Pixiv nHanced's states: its page of the options page, with the link's
// address chosen; and on the stand-in pixiv, signed in, an artwork's page
// with the share button as it is, the same page once the button was clicked
// (pressed, with the toast saying what came of it); and on its followed feed,
// the preview of a work of one image, of one of several with its strip, at
// one of them that is very tall, of one shared, and with the tags open.
import { By, Key } from "selenium-webdriver";
import { PIXIV_FEED_PATH, PIXIV_WORK } from "../../src/test/pixiv.ts";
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

/** The preview of a work of the feed, signed in, at its image `at`, loaded. */
async function preview(scene: Scene, id: number, at = 0): Promise<void> {
  const { driver } = scene;
  await signInToPixiv(scene);
  await driver.get(`https://${PIXIV}${PIXIV_FEED_PATH}`);
  await scene.waitFor(By.css("html.pnx-ui"), "The tool");
  await driver
    .actions()
    .move({ origin: driver.findElement(By.css(`a[href$="/${id}"] img`)) })
    .perform();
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
  { tool, name: "artwork", page: "site", reach: artwork },
  {
    tool,
    name: "artwork-shared",
    page: "site",
    reach: async (scene) => {
      await artwork(scene);
      await scene.driver.findElement(BUTTON).click();
      // The toast is there once the share is through, and the button pressed.
      await scene.waitUntil(
        () =>
          scene.driver.executeScript<boolean>(
            `return document.querySelector(".pnx-share-button")?.getAttribute("aria-pressed") === "true"
               && (document.querySelector(".pnx-toast")?.textContent ?? "").startsWith("Copied the link");`,
          ),
        "The share",
        30_000,
      );
      // The pointer is moved off the button, which it would show turned.
      await scene.driver
        .actions()
        .move({ origin: scene.driver.findElement(By.css("main")), x: 0, y: 0 })
        .perform();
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
      await scene.driver.findElement(By.css(".pnx-lb-share")).click();
      await scene.waitUntil(
        () =>
          scene.driver.executeScript<boolean>(
            `return (document.querySelector(".pnx-toast")?.textContent ?? "").startsWith("Copied the link, bookmarked");`,
          ),
        "The share",
        30_000,
      );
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
];
