// Danbooru nHanced's share button (#76), from the stand-in Danbooru's
// preview: a post whose source is on the stand-in Twitter is liked,
// retweeted and its poster followed there, by Twitter nHanced's part in
// Twitter's page; a post whose source is on the stand-in pixiv is bookmarked
// and its artist followed, by Pixiv nHanced's part in the work's page (#80).
// Both are done in
// the one tab the background script keeps hidden, one share after the other,
// and the tab strip shows Danbooru's page alone. A second click takes each
// back. The background script asks Danbooru for the source itself, without
// cookies. That the tab is closed once no share has come for 30 seconds is
// the unit tests' (`src/background/hidden-tab.test.ts`): the built
// extension's wait cannot be made shorter. A post liked and retweeted by
// hand on the stand-in Twitter shows in the preview as Twitter nHanced
// remembers it, and a work bookmarked on the stand-in pixiv as pixiv says,
// asked with the default store's cookies (#81).
import { By, Key, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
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
/** Every word the toasts said in the test, step by step. */
const seen = new Set<string>();
/** Where the test's changes of a tab begin, in `tabChanges`. */
let from = 0;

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

beforeEach(async () => {
  seen.clear();
  x.takes = 0;
  from = (await toolkit.tabChanges()).length;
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

/** Wait until the badge of the source's site says `words`. */
async function badgeSays(driver: WebDriver, words: string) {
  const badge = await driver.findElement(By.css(".dbx-lb.dbx-open .dbx-lb-site"));
  await driver
    .wait(async () => (await badge.getAttribute("aria-label")) === words, 10_000)
    .catch(async (error: unknown) => {
      throw new Error(
        `The badge said ${JSON.stringify(await badge.getAttribute("aria-label"))}; pixiv was asked ${JSON.stringify(pixiv.asked)}`,
        { cause: error },
      );
    });
}

/** Wait for a toast of the shares to say `words`, else say what they and the stand-ins said. */
async function toastSays(driver: WebDriver, words: string) {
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
      `The toasts said ${JSON.stringify([...seen])}; Twitter was told of ${JSON.stringify(x.done)}, pixiv of ${JSON.stringify(pixiv.done)} (${JSON.stringify(pixiv.visited)})`,
      { cause: error },
    );
  }
}

/** Wait until the stand-in Twitter has heard of `count` things done: its page reports each as it does it. */
const heard = (driver: WebDriver, count: number) =>
  driver.wait(
    () => x.done.length >= count,
    5_000,
    `Twitter was told of ${JSON.stringify(x.done)}`,
  );

/** That the tab strip shows Danbooru's page alone. */
async function onlyDanbooruShown() {
  expect(await toolkit.shownTabs()).toEqual([
    expect.stringMatching(new RegExp(`^https://${DANBOORU}/`)),
  ]);
}

/**
 * What the shares did with tabs since the test began, as Firefox's tab strip
 * saw it: each tab opened was hidden before it went anywhere, soon after it
 * was opened, and no tab was shown; Twitter's and pixiv's pages were loaded
 * only in a hidden tab. Answers those pages, in the order they were loaded,
 * with the tab each was loaded in.
 */
async function workedHidden(): Promise<{ tab: string; url: string }[]> {
  const changes = (await toolkit.tabChanges()).slice(from);
  const wrong: string[] = [];
  for (const shown of changes.filter(({ change }) => change === "show"))
    wrong.push(`${shown.tab} was shown`);
  for (const opened of changes.filter(({ change }) => change === "open")) {
    const own = changes.filter(({ tab }) => tab === opened.tab);
    const hidden = own.findIndex(({ change }) => change === "hide");
    const away = own.findIndex(
      ({ change, url }) => change === "load" && url !== "about:blank",
    );
    const stood = (own[hidden]?.at ?? Infinity) - opened.at;
    if (hidden < 0) wrong.push(`${opened.tab} was never hidden`);
    // In the tab strip for a moment: 1 to 50 ms as a rule, with room for a slow machine.
    else if (stood >= 1_000)
      wrong.push(`${opened.tab} stood in the tab strip for ${stood} ms`);
    if (away >= 0 && (hidden < 0 || hidden > away))
      wrong.push(`${opened.tab} went to ${own[away]?.url} before it was hidden`);
  }
  const worked = changes.filter(
    ({ change, url }) =>
      change === "load" &&
      (url?.startsWith(`https://${X}/`) || url?.startsWith(`https://${PIXIV}/`)),
  );
  for (const load of worked)
    if (!load.hidden) wrong.push(`${load.url} was loaded in a tab that is shown`);
  if (wrong.length)
    throw new Error(`${wrong.join("; ")}. The tabs: ${JSON.stringify(changes)}`);
  return worked.map(({ tab, url }) => ({ tab, url: url ?? "" }));
}

const POST = X_POSTS.fresh;

it("shares a post's source on Twitter, and takes it back", async () => {
  const { driver } = toolkit;
  await openDanbooru(driver, "/posts?tags=red_scarf");
  await openAt(driver, 1002);
  const button = await shareButton(driver);
  expect(await button.getAttribute("aria-label")).toBe(
    "Copy the link, like, retweet and follow the poster on Twitter (E)",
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
  await onlyDanbooruShown();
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
  await onlyDanbooruShown();
  expect(await button.getAttribute("aria-pressed")).toBe("false");
  // Both on the one page of Twitter that was loaded, in a hidden tab.
  expect(await workedHidden()).toHaveLength(1);

  // The tab waits, hidden, outside containers, on Twitter's page, for the next share.
  await driver.get(toolkit.page("options.html"));
  expect(
    await inExtension(
      driver,
      `return (await browser.tabs.query({ hidden: true })).map(
         ({ url, cookieStoreId, active }) => ({ url, cookieStoreId, active }),
       );`,
    ),
  ).toEqual([
    {
      url: `https://${X}/i/status/${POST.id}`,
      cookieStoreId: "firefox-default",
      active: false,
    },
  ]);
});

it("shares a post's source on pixiv, and takes it back", async () => {
  const { driver } = toolkit;
  await openDanbooru(driver, "/posts?tags=red_scarf");
  // Another thumbnail than the last test's, which the pointer rests on still.
  await openAt(driver, 1001);
  const button = await shareButton(driver);
  expect(await button.getAttribute("aria-label")).toBe(
    "Copy the link, bookmark and follow the artist on pixiv (E)",
  );
  // pixiv was asked whether the work is bookmarked, with the session of the
  // default store, by the background script.
  await badgeSays(driver, "On pixiv: not bookmarked");
  expect(pixiv.asked).toContainEqual({
    method: "GET",
    path: `/ajax/illust/${PIXIV_WORK.id}/bookmarkData`,
    signedIn: true,
  });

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
  await onlyDanbooruShown();
  expect(await button.getAttribute("aria-pressed")).toBe("true");
  await badgeSays(driver, "On pixiv: bookmarked");

  await button.click();
  await toastSays(driver, "Took back the bookmark on pixiv.");
  expect(pixiv.done.slice(2)).toEqual([{ action: "unbookmark", id: PIXIV_WORK.id }]);
  expect(pixiv.following).toContain(PIXIV_WORK.userId);
  await onlyDanbooruShown();
  await badgeSays(driver, "On pixiv: not bookmarked");
  expect(new Set((await workedHidden()).map(({ tab }) => tab)).size).toBe(1);
});

it("goes with A and D, and shares with E, the link on the clipboard from the key press", async () => {
  const { driver } = toolkit;
  const press = (key: string) => driver.actions().sendKeys(key).perform();
  const done = x.done.length;
  await openDanbooru(driver, "/posts?tags=red_scarf");
  await openAt(driver, 1002);
  await press("a");
  await shows(driver, 1001);
  await press("d");
  await shows(driver, 1002);
  await toolkit.takeClipboard();

  await press("e");
  await toastSays(
    driver,
    `Copied the link, liked and retweeted on Twitter. You follow @${POST.user} already.`,
  );
  expect(await toolkit.takeClipboard()).toBe(
    `https://x.com/${POST.user}/status/${POST.id}`,
  );

  await press("e");
  await toastSays(driver, "Took back the like and the retweet on Twitter.");
  await heard(driver, done + 4);
  expect(x.done.slice(done).map(({ action }) => action)).toEqual([
    "like",
    "repost",
    "unlike",
    "unrepost",
  ]);
  expect(await toolkit.takeClipboard()).toBe("");
});

it("shows on Danbooru a work pixiv says is bookmarked, with the share button pressed", async () => {
  const { driver } = toolkit;
  // Bookmarked by hand on pixiv, as the stand-in keeps it.
  pixiv.bookmarks.set(PIXIV_WORK.id, "a bookmark made by hand");
  try {
    // A page of its own: the page before keeps what pixiv said for its life.
    await openDanbooru(driver, "/posts?tags=red_scarf");
    await driver.actions().move({ x: 1, y: 1 }).perform();
    await openAt(driver, 1001);

    await badgeSays(driver, "On pixiv: bookmarked");
    const button = await shareButton(driver);
    expect(await button.getAttribute("aria-pressed")).toBe("true");
    expect(await button.getAttribute("aria-label")).toBe(
      "Take back the bookmark on pixiv (E)",
    );
  } finally {
    pixiv.bookmarks.delete(PIXIV_WORK.id);
  }
});

it("shares two sources in a row in the one hidden tab, the second after the first", async () => {
  const { driver } = toolkit;
  const twitterDone = x.done.length;
  const pixivDone = pixiv.done.length;
  await openDanbooru(driver, "/posts?tags=red_scarf");
  await openAt(driver, 1002);

  // One on Twitter, whose server takes its time, then at once one on pixiv,
  // whose page is not loaded before Twitter has answered.
  x.takes = 700;
  await (await shareButton(driver)).click();
  await driver.actions().sendKeys(Key.ARROW_LEFT).perform();
  await shows(driver, 1001);
  await (await shareButton(driver)).click();

  // The second waits for the first, its toast under the first's.
  await toastSays(driver, "Waiting for the share before it…");
  const boxes = await driver.executeScript<{ top: number; bottom: number }[]>(
    `return [...document.querySelectorAll(".dbx-toast")].map((toast) => {
       const { top, bottom } = toast.getBoundingClientRect();
       return { top, bottom };
     })`,
  );
  expect(boxes).toHaveLength(2);
  expect(boxes[0]?.bottom).toBeLessThanOrEqual(boxes[1]?.top ?? -Infinity);

  // The like and the retweet were taken back by the first test; the follows stay.
  await toastSays(
    driver,
    `Copied the link, liked and retweeted on Twitter. You follow @${POST.user} already.`,
  );
  await toastSays(
    driver,
    `Copied the link and bookmarked on pixiv. You follow ${PIXIV_WORK.userName} on pixiv already.`,
  );
  expect(x.done.slice(twitterDone)).toEqual([
    { action: "like", id: POST.id },
    { action: "repost", id: POST.id },
  ]);
  expect(pixiv.done.slice(pixivDone)).toEqual([
    { action: "bookmark", id: PIXIV_WORK.id },
  ]);
  await onlyDanbooruShown();

  // Twitter's page, which is not loaded again where the tab is on it still from
  // a test before, then pixiv's, in one tab.
  const worked = await workedHidden();
  expect([[X, PIXIV], [PIXIV]]).toContainEqual(
    worked.map(({ url }) => new URL(url).host),
  );
  const opened = (await toolkit.tabChanges())
    .slice(from)
    .filter(({ change }) => change === "open");
  expect(new Set([...opened, ...worked].map(({ tab }) => tab)).size).toBe(1);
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
  const before = x.done.length;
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
  await heard(driver, before + 2);
  expect(x.done.slice(before)).toEqual([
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
  const button = await shareButton(driver);
  expect(await button.getAttribute("aria-pressed")).toBe("true");
  expect(await button.getAttribute("aria-label")).toBe(
    "Take back the like and the retweet on Twitter (E)",
  );
});
