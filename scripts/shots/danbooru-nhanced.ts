// Danbooru nHanced's states: its page of the options page with saved
// searches, as it is, with some of its groups folded, and searched (rows
// found, saved searches found in a folded group, nothing found); the sidebar
// beside it, open over a narrow window and folded to its icons in a wide one (the
// page of the tool with the most groups); and on the stand-in Danbooru the
// filter bar, the menu of saved searches and its dialog, and the preview,
// with and without its tags, and with its source shared on the stand-in
// pixiv. The preview's post 1001 has its source on pixiv, whose badge names
// the site alone; 1002 has its source on the stand-in Twitter, shown once
// not seen there and once seen liked and retweeted (#81).
import { By } from "selenium-webdriver";
import { PIXIV_SESSION, PIXIV_WORK } from "../../src/test/pixiv.ts";
import { X_POSTS } from "../../src/test/x.ts";
import { openDanbooru } from "../../tests/e2e/danbooru.ts";
import { inExtension, type } from "../../tests/e2e/pages.ts";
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

/** The tool's page of the options page, with the saved searches kept. */
async function optionsPage(scene: Scene): Promise<void> {
  await scene.driver.get(scene.page("options.html#danbooru-nhanced"));
  await keepSearches(scene);
  await scene.driver.navigate().refresh();
  await scene.waitFor(
    By.xpath("//ul[@aria-label='Saved searches']/li[@aria-label='Safe scarves']"),
    "The saved searches",
  );
}

/** The tool's page of the options page, with `typed` in its search. */
async function searched(scene: Scene, typed: string): Promise<void> {
  await optionsPage(scene);
  await type(
    scene.driver,
    scene.driver.findElement(By.css("input[aria-label='Filter the settings']")),
    typed,
  );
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

/** The preview open on a post, the first by default, its picture loaded. */
async function preview(scene: Scene, id = 1001): Promise<void> {
  const { driver } = scene;
  await openDanbooru(driver, "/posts?tags=red_scarf");
  const thumbnail = await driver.findElement(By.css(`#post_${id} a.post-preview-link`));
  await driver.actions().move({ origin: thumbnail }).perform();
  await scene.waitUntil(
    () =>
      driver.executeScript<boolean>(
        `const media = document.querySelector(".dbx-lb.dbx-open .dbx-lb-media");
         return media?.dataset.postId === arguments[0] && media.complete && media.naturalWidth > 0;`,
        String(id),
      ),
    `The preview of post ${id}, its picture loaded,`,
  );
}

/** The preview of post 1002, whose source is on the stand-in Twitter, once its badge says `words`. */
async function previewOnTwitter(scene: Scene, words: string): Promise<void> {
  await preview(scene, 1002);
  await scene.waitUntil(
    async () =>
      (
        await scene.driver
          .findElement(By.css(".dbx-lb.dbx-open .dbx-lb-site"))
          .getAttribute("aria-label")
      )?.startsWith(words) ?? false,
    `The badge saying "${words}"`,
  );
}

export const DANBOORU_NHANCED_STATES: State[] = [
  { tool, name: "page", page: "options", reach: optionsPage },
  {
    tool,
    name: "folded",
    page: "options",
    reach: async (scene) => {
      await scene.keep({
        "options.folded": ["filter-bar", "preview", "videos"].map(
          (group) => `${tool}/${group}`,
        ),
      });
      await optionsPage(scene);
    },
  },
  {
    tool,
    name: "search",
    page: "options",
    reach: async (scene) => {
      await searched(scene, "sound");
      await scene.waitUntil(
        async () =>
          (await scene.driver.findElements(By.xpath("//h3[not(ancestor::*[@hidden])]")))
            .length === 2,
        "The filter bar and the videos found, and nothing else",
      );
    },
  },
  {
    tool,
    name: "search-saved",
    page: "options",
    reach: async (scene) => {
      await scene.keep({ "options.folded": [`${tool}/saved-searches`] });
      await searched(scene, "scarf");
      await scene.waitFor(
        By.xpath("//button[contains(., 'folds again once the search is emptied')]"),
        "The saved searches found, in their folded group",
      );
    },
  },
  {
    tool,
    name: "search-nothing",
    page: "options",
    reach: async (scene) => {
      await searched(scene, "orchids");
      await scene.waitFor(
        By.xpath("//p[contains(., 'Nothing on this page holds')]"),
        "What the page says where nothing is found",
      );
    },
  },
  {
    tool,
    name: "sidebar",
    page: "options",
    windows: ["narrow"],
    reach: async (scene) => {
      await optionsPage(scene);
      await scene.driver.findElement(By.css('header [data-sidebar="trigger"]')).click();
      await scene.waitFor(
        By.xpath("//*[@role='dialog']//ul[@aria-label='Groups of Danbooru nHanced']"),
        "The sidebar over the page",
      );
    },
  },
  {
    tool,
    name: "sidebar-folded",
    page: "options",
    windows: ["wide"],
    reach: async (scene) => {
      await optionsPage(scene);
      await scene.driver
        .findElement(By.css('[data-sidebar="footer"] [data-sidebar="trigger"]'))
        .click();
      await scene.waitFor(
        By.css('[data-state="collapsed"][data-collapsible="icon"]'),
        "The sidebar folded to its icons",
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
  {
    tool,
    name: "preview-twitter",
    page: "site",
    reach: (scene) =>
      previewOnTwitter(
        scene,
        "On Twitter: not seen liked or retweeted in this browser",
      ),
  },
  {
    tool,
    name: "preview-twitter-seen",
    page: "site",
    reach: async (scene) => {
      // Twitter nHanced saw the post liked and retweeted, two hours ago.
      await scene.keep({
        [`twitterNhanced.seen.${X_POSTS.fresh.id}`]: {
          liked: true,
          retweeted: true,
          at: Date.now() - 2 * 60 * 60 * 1000 - 60_000,
        },
      });
      await previewOnTwitter(
        scene,
        "On Twitter: seen liked and retweeted, 2 hours ago",
      );
    },
  },
  {
    tool,
    name: "preview-shared",
    page: "site",
    reach: async (scene) => {
      const { driver } = scene;
      // Signed in to the stand-in pixiv, outside containers.
      await driver.get(scene.page("options.html"));
      await inExtension(
        driver,
        `await browser.cookies.set({
           url: "https://www.pixiv.net/", name: args[0], value: args[1],
           secure: true, storeId: "firefox-default",
         });`,
        PIXIV_SESSION.name,
        PIXIV_SESSION.value,
      );
      await preview(scene);
      await driver.findElement(By.css(".dbx-lb.dbx-open button.dbx-lb-share")).click();
      const words = `Copied the link, bookmarked on pixiv, and followed ${PIXIV_WORK.userName}.`;
      await scene.waitUntil(
        () =>
          driver.executeScript<boolean>(
            `return [...document.querySelectorAll(".dbx-toast.dbx-show")].some((toast) => toast.textContent === arguments[0])`,
            words,
          ),
        "The share on pixiv",
        45_000,
      );
    },
  },
];
