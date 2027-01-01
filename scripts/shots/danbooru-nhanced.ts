// Danbooru nHanced's states: its page of the options page with saved
// searches, as it is, with some of its groups folded, and searched (rows
// found, saved searches found in a folded group, nothing found); the sidebar
// beside it, open over a narrow window and folded to its icons in a wide one (the
// page of the tool with the most groups); and on the stand-in Danbooru the
// filter bar, the menu of saved searches and its dialog, and the preview,
// with and without its tags, and with its source shared on the stand-in
// pixiv. The preview's post 1001 has its source on pixiv, which has no badge
// where pixiv could not tell (signed out), and says whether the work is
// bookmarked where it could, once not and once so (#81); 1002 has its source
// on the stand-in Twitter, shown once not seen there and once seen liked and
// retweeted (#81). The card of the artist (#110) is of one, of two, and of
// one that Danbooru has no entry of. In Danbooru's light theme: the filter bar, and the preview
// with what came of a share, once shared and once not (#97).
import { By } from "selenium-webdriver";
import { COMMENTARY, notesOn } from "../../src/test/danbooru.ts";
import { PIXIV_WORK } from "../../src/test/pixiv.ts";
import { X_POSTS } from "../../src/test/x.ts";
import { openDanbooru } from "../../tests/e2e/danbooru.ts";
import { type } from "../../tests/e2e/pages.ts";
import { signInToPixiv } from "../../tests/e2e/pixiv.ts";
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

/** Saved searches as the owner has them, with what each had new when it was last asked. */
const NEWS = [
  { name: "Lighthouses", query: "lighthouse", count: 0 },
  { name: "Made-up Painter", query: "made_up_artist", count: 3 },
  { name: "Cats at night", query: "order:score two_cats night", count: 11 },
  { name: "Snow, general only", query: "rating:g snow", count: null },
  { name: "", query: "harbor_(place)", count: 1234 },
];

/** The menu of saved searches on the first of `searches`, with what is new in each. */
async function menuWithNews(
  scene: Scene,
  searches: readonly { name: string; query: string; count: number | null }[],
): Promise<void> {
  const [current] = searches;
  if (!current) return;
  await scene.keep({
    "danbooruNhanced.savedSearches": searches.map(({ name, query }) => ({
      name,
      query,
    })),
    ...Object.fromEntries(
      searches.map(({ query, count }) => [
        `danbooruNhanced.new.${query}`,
        { newest: 1003, opened: true, count, at: Date.now() },
      ]),
    ),
  });
  await openDanbooru(scene.driver, `/posts?tags=${encodeURIComponent(current.query)}`);
  await scene.driver
    .findElement(By.css('.dbx-pill[aria-haspopup="menu"]:has(.dbx-new)'))
    .click();
  await scene.waitFor(
    By.css(".dbx-saved-list .dbx-menu-new .dbx-new"),
    "What is new in the saved searches",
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

/** The preview of post `id` once its badge says `words`. */
async function previewSaying(scene: Scene, id: number, words: string): Promise<void> {
  await preview(scene, id);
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

/** Share the post the preview shows, and wait until a toast says words that begin so. */
async function share(scene: Scene, what: string, words: string): Promise<void> {
  const { driver } = scene;
  await driver.findElement(By.css(".dbx-lb.dbx-open button.dbx-lb-share")).click();
  await scene.waitUntil(
    () =>
      driver.executeScript<boolean>(
        `return [...document.querySelectorAll(".dbx-toast.dbx-show")].some((toast) => toast.textContent.startsWith(arguments[0]))`,
        words,
      ),
    what,
    45_000,
  );
}

/** The preview once its post's source was shared on pixiv. */
async function shared(scene: Scene): Promise<void> {
  await signInToPixiv(scene);
  await preview(scene);
  await share(
    scene,
    "The share on pixiv",
    `Copied the link, bookmarked on pixiv, and followed ${PIXIV_WORK.userName}.`,
  );
}

/** The preview of a post with `count` notes and, where asked for, its artist's words, its text shown. */
async function pictureText(
  scene: Scene,
  id: 1001 | 1002,
  count: number,
  words = false,
): Promise<void> {
  const post = scene.danbooru.api.posts.get(id);
  if (post) {
    post.notes = notesOn(count, post.image_width, post.image_height);
    if (words) post.artist_commentary = COMMENTARY;
  }
  await preview(scene, id);
  await scene.driver.actions().sendKeys("r").perform();
  await scene.waitFor(
    By.css('.dbx-lb.dbx-open .dbx-lb-text-btn[aria-pressed="true"]'),
    "The picture's text",
  );
}

/** The preview with the card of the post's artists pinned, `names` their tags. */
async function artistCard(
  scene: Scene,
  names: string,
  theme: "dark" | "light" = "dark",
): Promise<void> {
  scene.danbooru.theme = theme;
  const post = scene.danbooru.api.posts.get(1001);
  if (post) post.tag_string_artist = names;
  await preview(scene);
  await scene.driver.actions().sendKeys("c").perform();
  await scene.waitUntil(
    () =>
      scene.driver.executeScript<boolean>(
        `const card = document.querySelector(".dbx-lb-card:not([hidden])");
         return !!card && !card.textContent.includes("Asking Danbooru");`,
      ),
    "The card of the artist, answered,",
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
  {
    tool,
    name: "filter-bar-light",
    page: "site",
    reach: async (scene) => {
      scene.danbooru.theme = "light";
      await bar(scene);
    },
  },
  { tool, name: "saved-searches", page: "site", reach: menu },
  {
    tool,
    name: "saved-searches-new",
    page: "site",
    reach: (scene) => menuWithNews(scene, NEWS),
  },
  {
    tool,
    name: "saved-searches-new-light",
    page: "site",
    reach: async (scene) => {
      scene.danbooru.theme = "light";
      await menuWithNews(scene, NEWS);
    },
  },
  {
    tool,
    name: "saved-searches-new-long",
    page: "site",
    reach: async (scene) => {
      await menuWithNews(
        scene,
        Array.from({ length: 40 }, (_, at) => ({
          name: at % 4 ? `Made-up search ${at + 1}` : "",
          query: `made_up_${at + 1}${at % 5 ? "" : " with_a_rather_long_name_of_a_tag_(stand_in) order:score"}`,
          count: at % 7 === 3 ? null : at % 3 ? 0 : at * 9,
        })),
      );
      await scene.driver.executeScript(
        `document.querySelector(".dbx-saved-list").scrollTop = 700;`,
      );
    },
  },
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
    name: "preview-artist",
    page: "site",
    reach: (scene) => artistCard(scene, "made_up_artist"),
  },
  {
    tool,
    name: "preview-artist-light",
    page: "site",
    reach: (scene) => artistCard(scene, "made_up_artist", "light"),
  },
  {
    tool,
    name: "preview-artists",
    page: "site",
    reach: (scene) => artistCard(scene, "made_up_artist made_up_painter"),
  },
  {
    tool,
    name: "preview-artist-unknown",
    page: "site",
    reach: (scene) => artistCard(scene, "made_up_guest"),
  },
  // A tall picture and a wide one, each with few notes and with many.
  ...([1001, 1002] as const).flatMap((id) =>
    [2, 8, 16, 30].map((count): State => ({
      tool,
      name: `preview-text-${id === 1001 ? "tall" : "wide"}-${count}`,
      page: "site",
      reach: (scene) => pictureText(scene, id, count, count === 2 || count === 30),
    })),
  ),
  {
    tool,
    name: "preview-text-words",
    page: "site",
    reach: (scene) => pictureText(scene, 1002, 0, true),
  },
  {
    tool,
    name: "preview-text-light",
    page: "site",
    reach: async (scene) => {
      scene.danbooru.theme = "light";
      await pictureText(scene, 1001, 2, true);
    },
  },
  {
    tool,
    name: "preview-twitter",
    page: "site",
    reach: (scene) =>
      previewSaying(
        scene,
        1002,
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
      await previewSaying(
        scene,
        1002,
        "On Twitter: seen liked and retweeted, 2 hours ago",
      );
    },
  },
  {
    tool,
    name: "preview-pixiv",
    page: "site",
    reach: async (scene) => {
      await signInToPixiv(scene);
      await previewSaying(scene, 1001, "On pixiv: not bookmarked");
    },
  },
  {
    tool,
    name: "preview-pixiv-bookmarked",
    page: "site",
    reach: async (scene) => {
      // The work was bookmarked on pixiv, by hand or by a share.
      scene.pixiv.bookmarks.set(PIXIV_WORK.id, "5000");
      await signInToPixiv(scene);
      await previewSaying(scene, 1001, "On pixiv: bookmarked");
    },
  },
  {
    tool,
    name: "preview-shared",
    page: "site",
    reach: shared,
  },
  {
    tool,
    name: "preview-shared-light",
    page: "site",
    reach: async (scene) => {
      scene.danbooru.theme = "light";
      await shared(scene);
    },
  },
  {
    tool,
    name: "preview-share-failed-light",
    page: "site",
    reach: async (scene) => {
      scene.danbooru.theme = "light";
      await preview(scene, 1002);
      // The post is gone from Danbooru meanwhile, so that its source cannot be asked for.
      scene.danbooru.api.posts.delete(1002);
      await share(scene, "The share that failed", "Copied the link. ");
    },
  },
];
