// Danbooru nHanced's share button (#76), from the stand-in Danbooru's
// preview: a post whose source is on the stand-in X is liked, reposted and
// its poster followed there, by Twitter nHanced's part in X's page, in a tab
// the extension opens and closes; a post whose source is on the stand-in
// pixiv is bookmarked and its artist followed, by a script in the work's
// page, in a tab of its own as well. A second click takes each back. The
// background script asks Danbooru for the source itself, without cookies.
// A post liked and retweeted by hand on the stand-in X shows in the preview
// as Twitter nHanced remembers it (#81).
import { By, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { PIXIV_SESSION, PIXIV_WORK } from "../../src/test/pixiv.ts";
import { X_POSTS } from "../../src/test/x.ts";
import {
  CDN,
  type CdnStandIn,
  DANBOORU,
  type DanbooruStandIn,
  openDanbooru,
  standInCdn,
  standInDanbooru,
} from "./danbooru.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { inExtension } from "./pages.ts";
import { PIXIV, type PixivServer, standInPixivServer } from "./pixiv.ts";
import { standInX, X, type XStandIn } from "./x.ts";

let toolkit: Toolkit;
let danbooru: DanbooruStandIn;
let cdn: CdnStandIn;
let x: XStandIn;
let pixiv: PixivServer;

beforeAll(async () => {
  danbooru = standInDanbooru();
  cdn = standInCdn();
  x = standInX();
  pixiv = standInPixivServer();
  toolkit = await startFirefox({
    sites: {
      [DANBOORU]: danbooru.answer,
      [CDN]: cdn.answer,
      [X]: x.answer,
      [PIXIV]: pixiv.listener,
    },
  });
  // The owner is signed in to pixiv, outside containers.
  const { driver } = toolkit;
  await driver.get(toolkit.page("options.html"));
  await inExtension(
    driver,
    `await browser.cookies.set({
       url: "https://www.pixiv.net/", name: args[0], value: args[1],
       secure: true, storeId: "firefox-default",
     });`,
    PIXIV_SESSION.name,
    PIXIV_SESSION.value,
  );
});

afterAll(async () => {
  await toolkit?.quit();
});

/** Rest the pointer on a thumbnail of the list, and wait for the preview to show it. */
async function openAt(driver: WebDriver, id: number) {
  const link = await driver.findElement(By.css(`#post_${id} a.post-preview-link`));
  await driver.actions().move({ origin: link }).perform();
  await shows(driver, id);
}

async function shows(driver: WebDriver, id: number) {
  await driver.wait(
    async () =>
      (await driver.executeScript<string | null>(
        `return document.querySelector(".dbx-lb.dbx-open .dbx-lb-media")?.dataset.postId ?? null`,
      )) === String(id),
    10_000,
    `The preview does not show post ${id}.`,
  );
}

const shareButton = (driver: WebDriver) =>
  driver.findElement(By.css(".dbx-lb.dbx-open button.dbx-lb-share"));

/** Wait for the share's toast to say `words`, else say what it and the stand-ins said. */
async function toastSays(driver: WebDriver, words: string) {
  const seen = new Set<string>();
  try {
    await driver.wait(async () => {
      const said = await driver.executeScript<string[]>(
        `return [...document.querySelectorAll(".dbx-toast")].map((toast) => toast.textContent)`,
      );
      for (const each of said) seen.add(each);
      return said.includes(words);
    }, 30_000);
  } catch (error) {
    throw new Error(
      `The toasts said ${JSON.stringify([...seen])}; X was told of ${JSON.stringify(x.done)}, pixiv of ${JSON.stringify(pixiv.done)} (${JSON.stringify(pixiv.visited)})`,
      { cause: error },
    );
  }
}

/** Wait until the stand-in X has heard of `count` things done: its page reports each as it does it. */
const heard = (driver: WebDriver, count: number) =>
  driver.wait(
    () => x.done.length >= count,
    5_000,
    `X was told of ${JSON.stringify(x.done)}`,
  );

/** The tabs open: the page's alone, once a share has closed its own. */
const tabs = async (driver: WebDriver) => (await driver.getAllWindowHandles()).length;

const POST = X_POSTS.fresh;

it("shares a post's source on Twitter, and takes it back", async () => {
  const { driver } = toolkit;
  await openDanbooru(driver, "/posts?tags=red_scarf");
  await openAt(driver, 1002);
  const button = await shareButton(driver);
  expect(await button.getAttribute("aria-label")).toBe(
    "Copy the link, like and retweet on Twitter",
  );
  danbooru.requests.length = 0;

  await button.click();
  await toastSays(
    driver,
    `Copied the link, liked and retweeted on Twitter, and followed @${POST.user}.`,
  );
  await heard(driver, 3);
  expect(x.done).toEqual([
    { action: "like", id: POST.id },
    { action: "repost", id: POST.id },
    { action: "follow", user: POST.user },
  ]);
  expect(x.visited).toEqual([{ path: `/i/status/${POST.id}` }]);
  expect(await tabs(driver)).toBe(1);
  // The background script asked Danbooru for the source, without the session.
  expect(danbooru.requests).toEqual([
    expect.objectContaining({
      method: "GET",
      url: "/posts/1002.json?only=id,source,pixiv_id",
      session: "none",
      status: 200,
    }),
  ]);
  expect(await button.getAttribute("aria-pressed")).toBe("true");

  await button.click();
  await toastSays(driver, "Took back the like and the retweet on Twitter.");
  await heard(driver, 5);
  expect(x.done.slice(3)).toEqual([
    { action: "unlike", id: POST.id },
    { action: "unrepost", id: POST.id },
  ]);
  expect(x.following).toContain(POST.user);
  expect(await tabs(driver)).toBe(1);
  expect(await button.getAttribute("aria-pressed")).toBe("false");
});

it("shares a post's source on pixiv, and takes it back", async () => {
  const { driver } = toolkit;
  await openDanbooru(driver, "/posts?tags=red_scarf");
  // Another thumbnail than the last test's, which the pointer rests on still.
  await openAt(driver, 1001);
  const button = await shareButton(driver);
  expect(await button.getAttribute("aria-label")).toBe(
    "Copy the link and bookmark on pixiv",
  );

  await button.click();
  await toastSays(
    driver,
    `Copied the link, bookmarked on pixiv, and followed ${PIXIV_WORK.userName}.`,
  );
  expect(pixiv.done).toEqual([
    { action: "bookmark", id: PIXIV_WORK.id },
    { action: "follow", userId: PIXIV_WORK.userId },
  ]);
  expect(pixiv.refused).toEqual([]);
  expect(await tabs(driver)).toBe(1);
  expect(await button.getAttribute("aria-pressed")).toBe("true");

  await button.click();
  await toastSays(driver, "Took back the bookmark on pixiv.");
  expect(pixiv.done.slice(2)).toEqual([{ action: "unbookmark", id: PIXIV_WORK.id }]);
  expect(pixiv.following).toContain(PIXIV_WORK.userId);
  expect(await tabs(driver)).toBe(1);
});

/** Wait until Twitter nHanced remembers the post `id` liked and retweeted, as the extension's own page reads it. */
async function remembered(driver: WebDriver, id: string) {
  const tab = await driver.getWindowHandle();
  await driver.switchTo().newWindow("tab");
  try {
    await driver.get(toolkit.page("options.html"));
    await driver.wait(
      async () => {
        const seen = await inExtension<{ liked?: boolean; retweeted?: boolean } | null>(
          driver,
          "return (await browser.storage.local.get(args[0]))[args[0]] ?? null;",
          `twitterNhanced.seen.${id}`,
        );
        return !!seen?.liked && !!seen.retweeted;
      },
      5_000,
      `Twitter nHanced does not remember post ${id} liked and retweeted.`,
    );
  } finally {
    await driver.close();
    await driver.switchTo().window(tab);
  }
}

it("shows on Danbooru a post liked and retweeted by hand on Twitter, with the share button pressed", async () => {
  const { driver } = toolkit;
  // A post not liked yet, and nothing remembered of it, whatever a test before did.
  x.posts.set(POST.id, { ...POST });
  await driver.get(toolkit.page("options.html"));
  await inExtension(
    driver,
    "await browser.storage.local.remove(args[0]);",
    `twitterNhanced.seen.${POST.id}`,
  );

  // On Twitter, by Twitter's own buttons, not by the share button.
  await driver.get(`https://${X}/${POST.user}/status/${POST.id}`);
  const like = await driver.wait(
    until.elementLocated(By.css('article button[data-testid="like"]')),
    10_000,
  );
  await like.click();
  await driver.wait(
    until.elementLocated(By.css('article button[data-testid="unlike"]')),
    5_000,
  );
  await driver.findElement(By.css('article button[data-testid="retweet"]')).click();
  const repost = await driver.wait(
    until.elementLocated(By.css('[role="menu"] [data-testid="retweetConfirm"]')),
    5_000,
  );
  await repost.click();
  await driver.wait(
    until.elementLocated(By.css('article button[data-testid="unretweet"]')),
    5_000,
  );
  expect(x.done.slice(-2)).toEqual([
    { action: "like", id: POST.id },
    { action: "repost", id: POST.id },
  ]);
  await remembered(driver, POST.id);

  // Later, on Danbooru: the post whose source it is.
  await openDanbooru(driver, "/posts?tags=red_scarf");
  // The pointer is taken off the thumbnail a test before may have left it on.
  await driver.actions().move({ x: 1, y: 1 }).perform();
  await openAt(driver, 1002);

  const badge = await driver.findElement(By.css(".dbx-lb.dbx-open .dbx-lb-site"));
  await driver.wait(
    async () =>
      (await badge.getAttribute("aria-label"))?.startsWith(
        "On Twitter: seen liked and retweeted, ",
      ) ?? false,
    5_000,
    "The badge does not say the post was seen liked and retweeted.",
  );
  expect(await badge.getText()).toBe("Twitter");
  const button = await shareButton(driver);
  expect(await button.getAttribute("aria-pressed")).toBe("true");
  expect(await button.getAttribute("aria-label")).toBe(
    "Take back the like and the retweet on Twitter",
  );
});
