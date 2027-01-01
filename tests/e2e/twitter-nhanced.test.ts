// Twitter nHanced's share button (#75), on the stand-in X's post: a click
// copies the post's link, likes it, reposts it and follows its poster
// through X's own controls; a second click takes the like and the repost
// back, and leaves the follow. And where the button stands (#97): right before
// the group at the bar's right end, always shown, with X's own buttons where X
// has them as far as there is room.
import { By, until } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { X_PICTURE, X_POSTS } from "../../src/test/x.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { standInX, X, type XStandIn } from "./x.ts";

let toolkit: Toolkit;
let x: XStandIn;

beforeAll(async () => {
  x = standInX();
  toolkit = await startFirefox({ sites: { [X]: x.answer } });
});

afterAll(async () => {
  await toolkit?.quit();
});

const POST = X_POSTS.fresh;

it("shares a post on Twitter in one click, and takes the like and the retweet back in a second", async () => {
  const { driver } = toolkit;
  await driver.get(`https://${X}/${POST.user}/status/${POST.id}`);
  const button = await driver.wait(
    until.elementLocated(By.css("button.tnx-share-button")),
    10_000,
  );
  expect(await button.getAttribute("aria-label")).toBe(
    `Copy the link, like, retweet and follow @${POST.user}`,
  );

  /** Wait for the toast to say `words`. */
  const toastSays = async (words: string) => {
    try {
      await driver.wait(async () => {
        const toast = await driver.findElements(By.css(".tnx-toast"));
        return toast[0] && (await toast[0].getAttribute("textContent")) === words;
      }, 15_000);
    } catch (error) {
      const shown = await driver.executeScript(
        "return document.querySelector('.tnx-toast')?.textContent ?? 'no toast'",
      );
      throw new Error(
        `The toast said: ${String(shown)}; X was told of ${JSON.stringify(x.done)}`,
        {
          cause: error,
        },
      );
    }
  };

  /** Wait until the stand-in has heard of `count` things done: the page reports each as it does it. */
  const heard = (count: number) =>
    driver.wait(
      () => x.done.length >= count,
      5_000,
      `X was told of ${JSON.stringify(x.done)}`,
    );

  await button.click();
  await toastSays(`Copied the link, liked, retweeted and followed @${POST.user}.`);
  await heard(3);
  expect(x.done).toEqual([
    { action: "like", id: POST.id },
    { action: "repost", id: POST.id },
    { action: "follow", user: POST.user },
  ]);
  expect(await button.getAttribute("aria-pressed")).toBe("true");

  await button.click();
  await toastSays("Took back the like and the retweet.");
  await heard(5);
  expect(x.done.slice(3)).toEqual([
    { action: "unlike", id: POST.id },
    { action: "unrepost", id: POST.id },
  ]);
  expect(x.following).toContain(POST.user);
  expect(await button.getAttribute("aria-pressed")).toBe("false");
});

/** Where a button stands: its left edge, its top, its width and its height. */
type Place = [x: number, y: number, width: number, height: number];
/** A post's bar as the tool leaves it, and the same one without the tool. */
type Bar = {
  /** Where the bar begins and ends. */
  from: number;
  to: number;
  /** X's own buttons, in their order, and the same without the tool. */
  own: Place[];
  without: Place[];
  /** The tool's button, where it is shown. */
  share: Place | null;
  /** Every button that is shown, the tool's among them, in the page's order. */
  all: Place[];
  /** The counts of which a part is cut off or stands outside their button. */
  cut: string[];
};

/**
 * Measure the bar of each post on the page, then once more with the tool's
 * buttons taken out, before the tool hears of that and draws them again.
 */
const barsOf = () =>
  toolkit.driver.executeScript<Bar[]>(`
    const bars = [...document.querySelectorAll('article div[role="group"]')];
    const place = (element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return [x, y, width, height];
    };
    const shown = (bar, which) => [...bar.querySelectorAll(which)]
      .filter((button) => button.getClientRects().length).map(place);
    const own = (bar) => shown(bar, "button:not(.tnx-share-button)");
    const cut = (bar) =>
      [...bar.querySelectorAll('[data-testid="app-text-transition-container"]')]
        .filter((count) => {
          const words = document.createRange();
          words.selectNodeContents(count);
          const { left, right } = words.getBoundingClientRect();
          return [count.parentElement, count.closest("button")].some((box) => {
            const around = box.getBoundingClientRect();
            return left < around.left - 0.1 || right > around.right + 0.1;
          });
        })
        .map((count) => count.textContent);
    const found = bars.map((bar) => {
      const { left, right } = bar.getBoundingClientRect();
      return {
        from: left,
        to: right,
        own: own(bar),
        share: shown(bar, ".tnx-share-button")[0] ?? null,
        all: shown(bar, "button"),
        cut: cut(bar),
      };
    });
    for (const share of document.querySelectorAll(".tnx-share")) share.remove();
    return found.map((bar, at) => ({ ...bar, without: own(bars[at]) }));
  `);

/** Wait until each of `count` posts has its button. */
const drawn = (count: number) =>
  toolkit.driver.wait(
    async () =>
      (await toolkit.driver.findElements(By.css(".tnx-share-button"))).length === count,
    10_000,
    "Not every post has its share button.",
  );

/** The bars of a page of the stand-in, which has `count` posts. */
async function barsAt(path: string, count: number): Promise<Bar[]> {
  await toolkit.driver.get(`https://${X}${path}`);
  await drawn(count);
  return barsOf();
}

const near = (value: number, to: number, by = 1) =>
  expect(Math.abs(value - to), `${value} is not about ${to}`).toBeLessThan(by);

/**
 * The button is shown, right before the group at the bar's right end, which
 * begins with the own button `next`: as far from that one's icon as X's icons
 * are from each other in a timeline, on one line with it.
 */
function standsBefore(bar: Bar | undefined, next: number) {
  const after = bar?.own[next];
  if (!bar?.share || !after) throw new Error(`No button: ${JSON.stringify(bar)}`);
  near(after[0] - bar.share[0], 30.75);
  near(bar.share[1] + bar.share[3] / 2, after[1] + after[3] / 2);
  // Nothing stands between the two.
  expect(bar.all[next]).toEqual(bar.share);
}

/** Every button is inside the bar, none is over another, and no count is cut off. */
function fits(bar: Bar | undefined) {
  if (!bar) throw new Error("No bar.");
  const edges = bar.all.flatMap(([x, , width]) => [x, x + width]);
  for (const [at, edge] of [...edges, bar.to].entries())
    expect(edge, `Edge ${at} of ${JSON.stringify(bar.all)}`).toBeGreaterThanOrEqual(
      (at ? (edges[at - 1] ?? 0) : bar.from) - 0.1,
    );
  expect(bar.cut).toEqual([]);
}

it("stands right before the group at the right in a timeline, and moves none of Twitter's buttons", async () => {
  const [first, second, withoutGrok] = await barsAt("/home", 3);

  // The stand-in's bar is X's, as measured in a picture of the owner's timeline.
  const steps = first?.without.map(([x]) => x - (first.without[0]?.[0] ?? 0)) ?? [];
  for (const [at, step] of [0, 146, 292, 438, 468.5, 499].entries())
    near(steps[at] ?? 0, step);
  expect(first?.own).toHaveLength(6);
  expect(withoutGrok?.own).toHaveLength(5);

  for (const bar of [first, second, withoutGrok]) {
    expect(bar?.own).toEqual(bar?.without);
    standsBefore(bar, 3);
    fits(bar);
  }
});

it('stands right before "Share post" on a post\'s own page, after the bookmark, and moves nothing', async () => {
  const { post } = X_PICTURE;
  const [bar] = await barsAt(`/${post.user}/status/${post.id}`, 1);

  // As measured in the owner's picture: four columns, then "Share post".
  const from = bar?.from ?? 0;
  const places = bar?.without.map(([x]) => x - from) ?? [];
  for (const [at, place] of [4, 138, 272, 406, 540].entries())
    near(places[at] ?? 0, place, 2);

  expect(bar?.own).toEqual(bar?.without);
  standsBefore(bar, 4);
  fits(bar);
});

it("is shown in the view of a picture, where Twitter's buttons give way by what it lacks", async () => {
  const { post, replies } = X_PICTURE;
  const [shown, first, second, third] = await barsAt(
    `/${post.user}/status/${post.id}/photo/1`,
    replies.length + 1,
  );

  // The panel is as wide as the owner's.
  near((shown?.to ?? 0) - (shown?.from ?? 0), 316);
  near((first?.to ?? 0) - (first?.from ?? 0), 268);

  // The post, with its bookmark: each of X's buttons but the last gives way by a few pixels.
  standsBefore(shown, 4);
  fits(shown);
  const moved = shown?.own.map(([x], at) => (shown.without[at]?.[0] ?? 0) - x) ?? [];
  expect(moved[0]).toBe(0);
  expect(moved.at(-1)).toBe(0);
  for (const by of moved.slice(1, -1)) expect(by).toBeGreaterThan(0);
  expect(Math.max(...moved)).toBeLessThan(16);

  // A reply with room for it: nothing moves.
  expect(first?.own).toEqual(first?.without);
  for (const reply of [first, second, third]) {
    standsBefore(reply, 3);
    fits(reply);
    expect(reply?.own.at(-1)).toEqual(reply?.without.at(-1));
  }
  // The bar under the picture is no post's.
  expect(
    await toolkit.driver.findElements(By.css(".stand-in-picture .tnx-share-button")),
  ).toEqual([]);
});

it("leaves every count whole in the view of a picture, as long as X writes them", async () => {
  const { driver } = toolkit;
  const { post, replies } = X_PICTURE;
  await driver.get(`https://${X}/${post.user}/status/${post.id}/photo/1`);
  await drawn(replies.length + 1);
  await driver.executeScript(`
    for (const count of document.querySelectorAll(
      'article [data-testid="app-text-transition-container"] span',
    )) count.textContent = "17.7K";
  `);

  const [shown, ...rest] = await barsOf();
  standsBefore(shown, 4);
  fits(shown);
  expect(rest).toHaveLength(replies.length);
  for (const reply of rest) {
    standsBefore(reply, 3);
    fits(reply);
  }
});

it("is shown in a timeline as narrow as a phone's as well", async () => {
  const { driver } = toolkit;
  await driver.get(`https://${X}/home`);
  await drawn(3);
  // Firefox's window is never as narrow as that. A retweet's count is long, so
  // that its column has less to give than the reply's.
  await driver.executeScript(`
    document.querySelector("main").style.maxWidth = "330px";
    for (const count of document.querySelectorAll(
      '[data-testid="retweet"] [data-testid="app-text-transition-container"] span',
    )) count.textContent = "1.3K";
  `);

  const bars = await barsOf();
  expect(bars).toHaveLength(3);
  for (const bar of bars) {
    standsBefore(bar, 3);
    fits(bar);
  }
});
