// The background script's hidden tab at full speed (#99). Firefox slows a
// page that is not shown down: a timer comes once a second at most, and the
// frames come ever further apart. The stand-in Twitter and the stand-in pixiv
// wait here as a client's page does, for a timer, a frame and a
// `ResizeObserver`, before they draw a post and before a menu opens or
// closes: a share from Danbooru's preview took 17 seconds there, and gave the
// follow up. What holds here: a share goes through in a few seconds, the next
// one goes to its post within Twitter's page, or loads it where that does not
// show the post, and the page's timers are Firefox's own again once the job is
// through, as a page of Twitter that is shown always has them. That the next
// load cuts off nothing Twitter's page asked is `danbooru-share.test.ts`'s.
import { By, Key, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { PIXIV_WORK } from "../../src/test/pixiv.ts";
import { X_POSTS } from "../../src/test/x.ts";
import {
  CDN,
  DANBOORU,
  type DanbooruStandIn,
  openDanbooru,
  standInCdn,
  standInDanbooru,
} from "./danbooru.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { inExtension } from "./pages.ts";
import { PIXIV, type PixivServer, signInToPixiv, standInPixivServer } from "./pixiv.ts";
import { standInX, X, type XStandIn } from "./x.ts";

/**
 * How long a share may take, in ms, on a slow machine too: a fraction of a
 * second as a rule, and 6 seconds at least where the page is slowed down, as
 * it has to wait for a timer or a frame six times.
 */
const SOON = 5_000;

/** Danbooru's posts whose sources are the stand-in Twitter's. */
const FRESH = { post: 1002, ...X_POSTS.fresh };
const QUOTING = { post: 1003, ...X_POSTS.quoting };

let toolkit: Toolkit;
let danbooru: DanbooruStandIn;
let x: XStandIn;
let pixiv: PixivServer;

beforeAll(async () => {
  danbooru = standInDanbooru();
  x = standInX();
  pixiv = standInPixivServer({ waits: true });
  x.waits = ["timer", "frame", "resize"];
  const second = danbooru.api.posts.get(QUOTING.post);
  if (second) second.source = `https://${X}/${QUOTING.user}/status/${QUOTING.id}`;
  toolkit = await startFirefox({
    sites: {
      [DANBOORU]: danbooru.answer,
      [CDN]: standInCdn().answer,
      [X]: x.answer,
      [PIXIV]: pixiv.listener,
    },
  });
  await signInToPixiv(toolkit);
});

beforeEach(async () => {
  x.done.length = 0;
  x.visited.length = 0;
});

afterAll(async () => {
  await toolkit?.quit();
});

/** Open the preview at a post, by the pointer on its thumbnail. */
async function openAt(driver: WebDriver, id: number) {
  await openDanbooru(driver, "/posts?tags=red_scarf");
  await driver.actions().move({ x: 1, y: 1 }).perform();
  const link = await driver.findElement(By.css(`#post_${id} a.post-preview-link`));
  await driver.actions().move({ origin: link }).perform();
  await shows(driver, id);
}

const shows = (driver: WebDriver, id: number) =>
  driver.wait(
    async () =>
      (await driver.executeScript<string | null>(
        `return document.querySelector(".dbx-lb.dbx-open .dbx-lb-media")?.dataset.postId ?? null`,
      )) === String(id),
    10_000,
    `The preview does not show post ${id}.`,
  );

/**
 * Click the share button, and wait for what the share's toast says in the
 * end: its words, and how long that took in ms. The toast is taken away.
 */
async function share(driver: WebDriver): Promise<{ words: string; took: number }> {
  const button = await driver.findElement(
    By.css(".dbx-lb.dbx-open button.dbx-lb-share"),
  );
  const began = Date.now();
  await button.click();
  const words = await driver.wait(
    () =>
      driver.executeScript<string | null>(
        `const ended = [...document.querySelectorAll(".dbx-toast")]
           .find(({ textContent }) => !textContent.endsWith("…"));
         ended?.remove();
         return ended?.textContent ?? null;`,
      ),
    40_000,
    "The share did not come to an end.",
  );
  return { words: words ?? "", took: Date.now() - began };
}

const sharedWith = (user: string) =>
  `Copied the link, liked and retweeted on Twitter, and followed @${user}.`;
const loaded = () => x.visited.map(({ path }) => path);

it("shares a post in a few seconds where Twitter's page waits for timers and frames, and goes on to the next one without another load", async () => {
  const { driver } = toolkit;
  x.goes = true;
  await openAt(driver, FRESH.post);

  const first = await share(driver);
  expect(first.words).toBe(sharedWith(FRESH.user));
  expect(first.took).toBeLessThan(SOON);

  await driver.actions().sendKeys(Key.ARROW_RIGHT).perform();
  await shows(driver, QUOTING.post);
  const second = await share(driver);
  expect(second.words).toBe(sharedWith(QUOTING.user));
  expect(second.took).toBeLessThan(SOON);

  // Back at the first, its like and its retweet are taken back.
  await driver.actions().sendKeys(Key.ARROW_LEFT).perform();
  await shows(driver, FRESH.post);
  expect((await share(driver)).words).toBe(
    "Took back the like and the retweet on Twitter.",
  );

  expect(loaded()).toEqual([`/i/status/${FRESH.id}`]);
  await driver.wait(() => x.done.length >= 8, 5_000, JSON.stringify(x.done));
  expect(x.done).toEqual([
    { action: "like", id: FRESH.id },
    { action: "repost", id: FRESH.id },
    { action: "follow", user: FRESH.user },
    { action: "like", id: QUOTING.id },
    { action: "repost", id: QUOTING.id },
    { action: "follow", user: QUOTING.user },
    { action: "unlike", id: FRESH.id },
    { action: "unrepost", id: FRESH.id },
  ]);
});

/** What a page's own `setTimeout` is, and how fast its timers come, looked at in the page's world. */
type Timers = { driven: boolean; ran: number };

/**
 * A script that looks at a page's timers: whether the extension's script
 * stands in `setTimeout`, as the calls that lead to the reading of its delay
 * tell, and how many timers of 20 ms come one after the other in a second and
 * a half, as a `MessageChannel`, which Firefox does not slow down, counts it.
 */
const TIMERS = `async () => {
  let calls = "";
  clearTimeout(setTimeout(() => undefined, { valueOf: () => { calls = new Error().stack; return 0; } }));
  let ran = 0;
  let going = true;
  const again = () => { ran++; if (going) setTimeout(again, 20); };
  setTimeout(again, 20);
  const end = performance.now() + 1500;
  const channel = new MessageChannel();
  await new Promise((resolve) => {
    channel.port1.onmessage = () =>
      performance.now() >= end ? resolve() : channel.port2.postMessage(0);
    channel.port2.postMessage(0);
  });
  going = false;
  return { driven: /apply/.test(calls), ran };
}`;

/** The timers of the hidden tab's page, looked at from the extension's page in the current tab. */
const hiddenTimers = (driver: WebDriver) =>
  inExtension<Timers[]>(
    driver,
    `const tabs = await browser.tabs.query({ hidden: true });
     return Promise.all(tabs.map(async ({ id }) => {
       const [{ result }] = await browser.scripting.executeScript({
         target: { tabId: id }, world: "MAIN", func: ${TIMERS},
       });
       return result;
     }));`,
  );

it("has the page's timers come as Firefox has them again once the share is through, and never touches a page that is shown", async () => {
  const { driver } = toolkit;
  // A share just now, and the page after it.
  await openAt(driver, FRESH.post);
  expect((await share(driver)).words).toContain("liked and retweeted on Twitter");
  await driver.get(toolkit.page("options.html"));

  await expect
    .poll(() => hiddenTimers(driver), { timeout: 10_000, interval: 100 })
    .toEqual([{ driven: true, ran: expect.toSatisfy((ran: number) => ran <= 4) }]);

  // Twitter as the owner opens it, in the tab that is shown.
  await driver.get(`https://${X}/${FRESH.user}/status/${FRESH.id}`);
  const shown = await driver.executeAsyncScript<Timers>(
    `(${TIMERS})().then(arguments[arguments.length - 1]);`,
  );
  expect(shown.driven).toBe(false);
  expect(shown.ran).toBeGreaterThan(4);
});

it.each([
  [
    "where Twitter's page does not go there by itself",
    () => {
      x.goes = false;
    },
  ],
  [
    "where Twitter's policy refuses the worker, and its page is as slow as Firefox has it",
    () => {
      x.goes = true;
      // Nothing waited for: the slowed page would take half a minute for both.
      x.waits = [];
      x.policy = "worker-src 'none'";
    },
  ],
])("loads the next post %s", async (_, behaves) => {
  const { driver } = toolkit;
  // As if nothing had been shared yet: the hidden tab, whose page is as it was
  // before, is closed, and what the tests before did is forgotten.
  behaves();
  x.posts.set(FRESH.id, { ...X_POSTS.fresh });
  x.posts.set(QUOTING.id, { ...X_POSTS.quoting });
  await driver.get(toolkit.page("options.html"));
  await inExtension(
    driver,
    `const tabs = await browser.tabs.query({ hidden: true });
     await browser.tabs.remove(tabs.map(({ id }) => id));
     await browser.storage.local.remove(args.map((id) => "twitterNhanced.seen." + id));`,
    FRESH.id,
    QUOTING.id,
  );
  await openAt(driver, FRESH.post);

  expect((await share(driver)).words).toContain("liked and retweeted on Twitter");
  await driver.actions().sendKeys(Key.ARROW_RIGHT).perform();
  await shows(driver, QUOTING.post);
  expect((await share(driver)).words).toContain("liked and retweeted on Twitter");

  expect(loaded()).toEqual([`/i/status/${FRESH.id}`, `/i/status/${QUOTING.id}`]);
  await driver.wait(() => x.done.length >= 4, 5_000, JSON.stringify(x.done));
  expect(x.done).toEqual([
    { action: "like", id: FRESH.id },
    { action: "repost", id: FRESH.id },
    { action: "like", id: QUOTING.id },
    { action: "repost", id: QUOTING.id },
  ]);
});

it("shares a work in a few seconds where pixiv's page waits for a timer and a frame", async () => {
  const { driver } = toolkit;
  await openAt(driver, 1001);

  const shared = await share(driver);

  expect(shared.words).toBe(
    `Copied the link, bookmarked on pixiv, and followed ${PIXIV_WORK.userName}.`,
  );
  expect(shared.took).toBeLessThan(SOON);
});
