// Twitter nHanced's states: its page of the options page, with the posts
// it remembers (#81) and with the question before it forgets them, and on the
// stand-in X a post with its share button as it is, the same post once the
// button was clicked (pressed, with the toast saying what came of it), and
// a list of posts, one shared already.
import { By } from "selenium-webdriver";
import { X_POSTS } from "../../src/test/x.ts";
import { X } from "../../tests/e2e/x.ts";
import type { Scene, State } from "./scene.ts";

const tool = "twitter-nhanced";
const POST = X_POSTS.quoting;
const BUTTON = By.css("button.tnx-share-button");

/** Made-up posts Twitter nHanced remembers, seen liked, retweeted or both. */
const REMEMBERED = Object.fromEntries(
  [
    { liked: true, retweeted: true },
    { liked: true, retweeted: false },
    { liked: false, retweeted: true },
  ].map((sight, at) => [
    `twitterNhanced.seen.18700000000000001${at}`,
    { ...sight, at: Date.now() - at * 60_000 },
  ]),
);

/** The tool's page of the options page, with a link's address chosen and posts remembered. */
async function optionsPage(scene: Scene): Promise<void> {
  await scene.driver.get(scene.page("options.html#twitter-nhanced"));
  await scene.keep({ "twitterNhanced.linkHost": "fixupx.com", ...REMEMBERED });
  await scene.driver.navigate().refresh();
  await scene.waitFor(
    By.xpath("//*[@role='combobox'][contains(., 'fixupx.com')]"),
    "The link's address chosen",
  );
  await scene.waitFor(
    By.xpath("//*[normalize-space()='3 posts']"),
    "The posts it remembers",
  );
}

/** The post's own page, with the share button drawn. */
async function post(scene: Scene): Promise<void> {
  await scene.driver.get(`https://${X}/${POST.user}/status/${POST.id}`);
  await scene.waitFor(BUTTON, "The share button");
}

export const TWITTER_NHANCED_STATES: State[] = [
  {
    tool,
    name: "page",
    page: "options",
    reach: optionsPage,
  },
  {
    tool,
    name: "forget",
    page: "options",
    reach: async (scene) => {
      await optionsPage(scene);
      await scene.driver
        .findElement(By.xpath("//button[normalize-space()='Forget them']"))
        .click();
      await scene.waitFor(
        By.xpath(
          "//*[@role='dialog'][contains(., 'Forget the 3 posts it remembers?')]",
        ),
        "The question before the posts are forgotten",
      );
    },
  },
  { tool, name: "post", page: "site", reach: post },
  {
    tool,
    name: "post-shared",
    page: "site",
    reach: async (scene) => {
      await post(scene);
      await scene.driver.findElement(BUTTON).click();
      // The toast is there once the share is through: it is drawn when it says something.
      await scene.waitUntil(async () => {
        const [toast] = await scene.driver.findElements(By.css(".tnx-toast.tnx-show"));
        return !!toast && (await toast.getText()).startsWith("Copied the link");
      }, "The share");
      // The pointer is moved off the button, which it would show turned.
      await scene.driver
        .actions()
        .move({ origin: scene.driver.findElement(By.css("main")), x: 0, y: 0 })
        .perform();
    },
  },
  {
    tool,
    name: "timeline",
    page: "site",
    reach: async (scene) => {
      await scene.driver.get(`https://${X}/home`);
      await scene.waitUntil(
        async () => (await scene.driver.findElements(BUTTON)).length === 3,
        "A share button on each post",
      );
    },
  },
];
