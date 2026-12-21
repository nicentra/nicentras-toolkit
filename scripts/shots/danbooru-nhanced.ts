// Danbooru nHanced's states: its section of the options page with saved
// searches, and on the stand-in Danbooru the filter bar, the menu of saved
// searches and its dialog, and the preview, with and without its tags.
import { By } from "selenium-webdriver";
import { openDanbooru } from "../../tests/e2e/danbooru.ts";
import type { Scene, State } from "./scene.ts";

const tool = "danbooru-nhanced";

/** The search the site's page shows: one of the saved searches, which the bar names. */
const CURRENT = { name: "Safe scarves", query: "rating:g red_scarf" };
const SEARCH = `/posts?tags=${encodeURIComponent(CURRENT.query)}`;

/** Made-up saved searches, of the stand-in's tags. */
const SAVED_SEARCHES = [
  { name: "Scarves", query: "red_scarf" },
  { name: "Cats by the sea", query: "order:score two_cats lighthouse" },
  { name: "", query: "rating:g harbor_(place)" },
  CURRENT,
];

async function keepSearches(scene: Scene): Promise<void> {
  await scene.keep({ "danbooruNhanced.savedSearches": SAVED_SEARCHES });
}

/** The bar over the search, with the saved searches kept. */
async function bar(scene: Scene): Promise<void> {
  await keepSearches(scene);
  await openDanbooru(scene.driver, SEARCH);
}

async function menu(scene: Scene): Promise<void> {
  await bar(scene);
  // The menu's button says the saved search that is the current one.
  await scene.driver
    .findElement(
      By.xpath(`//button[@aria-haspopup='menu'][normalize-space()='${CURRENT.name}']`),
    )
    .click();
  await scene.waitFor(
    By.xpath("//button[contains(., 'Save current')]"),
    "The menu of saved searches",
  );
}

/** The preview open on the first post, its picture loaded. */
async function preview(scene: Scene): Promise<void> {
  const { driver } = scene;
  await openDanbooru(driver, "/posts?tags=red_scarf");
  const thumbnail = await driver.findElement(By.css("#post_1001 a.post-preview-link"));
  await driver.actions().move({ origin: thumbnail }).perform();
  await scene.waitUntil(
    () =>
      driver.executeScript<boolean>(
        `const media = document.querySelector(".dbx-lb.dbx-open .dbx-lb-media");
         return media?.dataset.postId === "1001" && media.complete && media.naturalWidth > 0;`,
      ),
    "The preview of post 1001, its picture loaded,",
  );
}

export const DANBOORU_NHANCED_STATES: State[] = [
  {
    tool,
    name: "section",
    page: "options",
    reach: async (scene) => {
      await scene.driver.get(scene.page("options.html"));
      await keepSearches(scene);
      await scene.driver.navigate().refresh();
      await scene.waitFor(
        By.xpath("//ul[@aria-label='Saved searches']/li[@aria-label='Safe scarves']"),
        "The saved searches",
      );
    },
  },
  { tool, name: "filter-bar", page: "site", reach: bar },
  { tool, name: "saved-searches", page: "site", reach: menu },
  {
    tool,
    name: "save-search",
    page: "site",
    reach: async (scene) => {
      await menu(scene);
      await scene.driver
        .findElement(By.xpath("//button[contains(., 'Save current')]"))
        .click();
      await scene.waitFor(
        By.xpath("//dialog//label[contains(., 'Name')]//input"),
        "The dialog that saves the search",
      );
    },
  },
  { tool, name: "preview", page: "site", reach: preview },
  {
    tool,
    name: "preview-tags",
    page: "site",
    reach: async (scene) => {
      await preview(scene);
      await scene.driver.actions().sendKeys("t").perform();
      await scene.waitFor(
        By.css(".dbx-lb.dbx-open .dbx-lb-tags:not([hidden])"),
        "The preview's tags",
      );
    },
  },
];
