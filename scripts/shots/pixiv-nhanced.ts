// Pixiv nHanced's states: its page of the options page, with the link's
// address chosen; and on the stand-in pixiv, signed in, an artwork's page
// with the share button as it is, the same page once the button was clicked
// (pressed, with the toast saying what came of it).
import { By } from "selenium-webdriver";
import { PIXIV_SESSION, PIXIV_WORK } from "../../src/test/pixiv.ts";
import { inExtension } from "../../tests/e2e/pages.ts";
import { PIXIV } from "../../tests/e2e/pixiv.ts";
import type { Scene, State } from "./scene.ts";

const tool = "pixiv-nhanced";
const BUTTON = By.css("button.pnx-share-button");

/** Sign the browser in to the stand-in pixiv, outside containers, from a page of the extension. */
export async function signInToPixiv(scene: Scene): Promise<void> {
  await scene.driver.get(scene.page("options.html"));
  await inExtension(
    scene.driver,
    `await browser.cookies.set({
       url: "https://www.pixiv.net/", name: args[0], value: args[1],
       secure: true, storeId: "firefox-default",
     });`,
    PIXIV_SESSION.name,
    PIXIV_SESSION.value,
  );
}

/** The artwork's page, signed in, with the share button drawn. */
async function artwork(scene: Scene): Promise<void> {
  await signInToPixiv(scene);
  await scene.driver.get(`https://${PIXIV}/en/artworks/${PIXIV_WORK.id}`);
  await scene.waitFor(BUTTON, "The share button");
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
];
