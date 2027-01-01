// Twitter nHanced's states: its page of the options page, with the posts
// it remembers (#81) and with the question before it forgets them, and on the
// stand-in X a post with its share button as it is, the same post once the
// button was clicked (pressed, with the toast saying what came of it), a
// share that X answered in part, the view of a picture with its narrow panel
// (#97), a list of posts, one shared already, and such a list on an X of another colour, after a share, with the focus on the
// button.
import { By, Key } from "selenium-webdriver";
import { X_PICTURE, X_POSTS } from "../../src/test/x.ts";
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

/** Three posts in a list, each with its share button. */
async function timeline(scene: Scene): Promise<void> {
  await scene.driver.get(`https://${X}/home`);
  await scene.waitUntil(
    async () => (await scene.driver.findElements(BUTTON)).length === 3,
    "A share button on each post",
  );
}

/** Wait until the toast says how a share ended, and move the pointer off the button, which it would show turned. */
async function shared(scene: Scene, look = ""): Promise<void> {
  await scene.waitUntil(async () => {
    const [toast] = await scene.driver.findElements(
      By.css(`.tnx-toast.tnx-show${look}`),
    );
    return !!toast && /^Copied the link[^…]*$/.test(await toast.getText());
  }, "The share");
  await scene.driver
    .actions()
    .move({ origin: scene.driver.findElement(By.css("main")), x: 0, y: 0 })
    .perform();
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
      await shared(scene);
    },
  },
  {
    tool,
    name: "post-failed",
    page: "site",
    reach: async (scene) => {
      scene.x.never = ["repost"];
      await post(scene);
      await scene.driver.findElement(BUTTON).click();
      await shared(scene, ".tnx-failed");
    },
  },
  {
    tool,
    name: "picture-view",
    page: "site",
    reach: async (scene) => {
      const { post: shown, replies } = X_PICTURE;
      await scene.driver.get(`https://${X}/${shown.user}/status/${shown.id}/photo/1`);
      await scene.waitUntil(
        async () =>
          (await scene.driver.findElements(BUTTON)).length === replies.length + 1,
        "A share button on the post and on each reply",
      );
    },
  },
  {
    tool,
    name: "timeline",
    page: "site",
    reach: timeline,
  },
  {
    tool,
    name: "timeline-accent",
    page: "site",
    reach: async (scene) => {
      // X's yellow, on which white words could not be read.
      scene.x.accent = "rgb(255, 212, 0)";
      await timeline(scene);
      await scene.driver.findElement(BUTTON).click();
      await shared(scene);
      // The ring is there for a focus that came by a key.
      await scene.driver.actions().sendKeys(Key.TAB).perform();
      await scene.driver
        .actions()
        .keyDown(Key.SHIFT)
        .sendKeys(Key.TAB)
        .keyUp(Key.SHIFT)
        .perform();
    },
  },
];
