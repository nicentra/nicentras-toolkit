// Twitter nHanced's share button (#75), on the stand-in X's post: a click
// copies the post's link, likes it, reposts it and follows its poster
// through X's own controls; a second click takes the like and the repost
// back, and leaves the follow. And where the button stands (#97): in the free
// room of the like's column, with X's own buttons where X has them.
import { By, until } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { X_POSTS } from "../../src/test/x.ts";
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

/** Where a bar's buttons stand: the left edge, the top, the width and the height of each. */
type Places = number[][];
/** A bar as the tool leaves it, the same one without the tool, and the tool's button, where it is shown. */
type Bar = { own: Places; without: Places; share: number[] | null };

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
    const own = () => bars.map((bar) =>
      [...bar.querySelectorAll("button:not(.tnx-share-button)")].map(place));
    const shares = bars.map((bar) => bar.querySelector(".tnx-share-button"));
    const found = bars.map((bar, at) => ({
      share: shares[at]?.getClientRects().length ? place(shares[at]) : null,
      own: own()[at],
    }));
    for (const share of document.querySelectorAll(".tnx-share")) share.remove();
    const without = own();
    return found.map((bar, at) => ({ ...bar, without: without[at] }));
  `);

/** Wait until each of `count` posts has its button. */
const drawn = (count: number) =>
  toolkit.driver.wait(
    async () =>
      (await toolkit.driver.findElements(By.css(".tnx-share-button"))).length === count,
    10_000,
    "Not every post has its share button.",
  );

/** The room between a button's right edge and the next one's left. */
const between = (left: number[] = [], right: number[] = []) =>
  (right[0] ?? 0) - (left[0] ?? 0) - (left[2] ?? 0);

it("stands right before what comes after the like, and moves none of Twitter's buttons", async () => {
  const { driver } = toolkit;
  await driver.get(`https://${X}/home`);
  await drawn(3);

  const [first, second, withoutGrok] = await barsOf();

  // The stand-in's bar is X's, as measured in a picture of the owner's timeline.
  const steps = first?.without.map(([x = 0]) => x - (first.without[0]?.[0] ?? 0)) ?? [];
  for (const [at, step] of [0, 146, 292, 438, 468.5, 499].entries())
    expect(Math.abs((steps[at] ?? 0) - step)).toBeLessThan(1);

  for (const bar of [first, second, withoutGrok]) {
    expect(bar?.own).toEqual(bar?.without);
    const [, , like, next, afterNext] = bar?.own ?? [];
    // As far from the next as X's own there are from each other, on one line with them.
    expect(
      Math.abs(between(bar?.share ?? [], next) - between(next, afterNext)),
    ).toBeLessThan(1);
    expect(between(like, bar?.share ?? [])).toBeGreaterThan(40);
    expect(bar?.share?.[1]).toBe(like?.[1]);
  }
  expect(first?.own).toHaveLength(6);
  expect(withoutGrok?.own).toHaveLength(5);

  // The post's own page, where the bookmark has a column as well.
  await driver.get(`https://${X}/${POST.user}/status/${POST.id}`);
  await drawn(1);
  const [alone] = await barsOf();
  expect(alone?.own).toEqual(alone?.without);
  expect(between(alone?.share ?? [], alone?.own[3])).toBeGreaterThan(0);
  expect(between(alone?.own[2], alone?.share ?? [])).toBeGreaterThan(0);
});

it("gives way to Twitter's buttons where the like's column has no room for it", async () => {
  const { driver } = toolkit;
  await driver.get(`https://${X}/home`);
  await drawn(3);
  // As in a window of a phone's width, which Firefox's window is never as narrow as.
  await driver.executeScript(
    "document.querySelector('main').style.maxWidth = '330px';",
  );

  const [narrow] = await barsOf();

  expect(narrow?.share).toBeNull();
  expect(narrow?.own).toEqual(narrow?.without);
});
