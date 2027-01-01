import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { heldIntersectionObserver } from "../../../../test/observers";
import {
  PIXIV_FEED_PATH,
  PIXIV_R18_FEED_PATH,
  type PixivStandIn,
  type PixivWork,
  pixivWorks,
  standInPixiv,
} from "../../../../test/pixiv";
import { showPixiv } from "../../../../test/pixiv-page";
import { createRecorder, forgetSeen, VISIT_GOES_ON } from "../../seen";
import { installFeed, MARK, OLD } from "./feed";

const DAY = 24 * 60 * 60_000;
const YESTERDAY = new Date(2026, 11, 31, 21, 40).getTime();
const MINUTE = 60_000;

/** The feed of yesterday: two pages of six works. */
const WORKS = pixivWorks(8_012, 12);
const paged = (works: readonly PixivWork[], size = 6) =>
  Array.from({ length: Math.ceil(works.length / size) }, (_, at) =>
    works.slice(at * size, (at + 1) * size),
  );

let view: ReturnType<typeof heldIntersectionObserver>;
let pixiv: PixivStandIn;
let hidden = false;
const stops: (() => void)[] = [];
const leave = () => {
  for (const stop of stops.splice(0)) stop();
};

beforeEach(() => {
  vi.useFakeTimers({ now: YESTERDAY });
  view = heldIntersectionObserver();
  pixiv = standInPixiv({ feed: paged(WORKS) });
  hidden = false;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() =>
    hidden ? "hidden" : "visible",
  );
});
afterEach(() => {
  leave();
  for (const toast of document.querySelectorAll(".pnx-toasts")) toast.remove();
  vi.useRealTimers();
});

/** Let what was begun come through. */
const settle = () => vi.advanceTimersByTimeAsync(50);

/** Open the feed anew, as a page that is loaded; the one before is left. */
async function open({
  path = PIXIV_FEED_PATH,
  signedIn = true,
  privateWindow = false,
  leftOff = true,
} = {}) {
  if (stops.length) {
    window.dispatchEvent(new Event("pagehide"));
    await settle();
  }
  leave();
  stops.push(showPixiv(pixiv, { path, signedIn, behaviour: { pageAfter: 10 } }));
  const stop = new AbortController();
  stops.push(() => stop.abort());
  const kept = { leftOff };
  const preview = { open: false };
  const feed = installFeed({
    kept,
    covered: () => preview.open,
    privateWindow,
    recorder: createRecorder(),
    signal: stop.signal,
  });
  feed.refresh();
  await settle();
  return { feed, kept, preview };
}

const linkOf = (id: number) =>
  document.querySelector<HTMLElement>(
    `a[data-ga4-label="thumbnail_link"][href$="/${id}"]`,
  ) as HTMLElement;

/** Have the works be in the window, as scrolling to them does. */
async function see(ids: readonly number[], ratio = 1) {
  for (const id of ids) view.show(linkOf(id), ratio);
  await settle();
}
const ids = (works: readonly PixivWork[]) => works.map(({ id }) => id);

/** Look at the whole first page, and come back `after` ms later. */
async function visited(seen = ids(WORKS.slice(0, 6)), after = DAY) {
  await open();
  await see(seen);
  window.dispatchEvent(new Event("pagehide"));
  await settle();
  vi.setSystemTime(YESTERDAY + after);
}

/** pixiv lists `count` works more, ahead of the others. */
const arrived = (count: number) => {
  pixiv.feed = paged([...pixivWorks(8_012 + count, count), ...pixiv.feed.flat()]);
};

const numberOf = (block: Element) =>
  Number(block.querySelector("a")?.getAttribute("href")?.split("/").at(-1));
/** The works that are dimmed, and what the mark says, at which work. */
const old = () => [...document.querySelectorAll(`[${OLD}]`)].map(numberOf);
const marks = () =>
  [...document.querySelectorAll(`[${MARK}]`)].map((block) => [
    numberOf(block),
    block.getAttribute(MARK),
  ]);
const count = () => document.querySelector(".pnx-new")?.textContent ?? null;
const keys = async () => Object.keys(await fakeBrowser.storage.local.get(null));

async function goTo(name: string) {
  screen.getByRole("link", { name }).click();
  await settle();
}

describe("the feed on a visit", () => {
  it("shows nothing on the first one, and remembers what was in the window", async () => {
    await open();
    await see([8_012, 8_011]);
    await see([8_010], 0.3);

    expect([old(), marks(), count()]).toEqual([[], [], null]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect((await keys()).toSorted()).toEqual([
      "pixivNhanced.feed.seen.8011",
      "pixivNhanced.feed.seen.8012",
      "pixivNhanced.feed.visit",
    ]);
  });

  it("dims what an earlier one saw, marks the first of them, and counts those before it", async () => {
    await visited();
    arrived(2);
    await open();

    expect(old()).toEqual([8_012, 8_011, 8_010, 8_009]);
    expect(marks()).toEqual([[8_012, "You were here yesterday at 21:40"]]);
    expect(count()).toBe("2 new since yesterday");
    // Beside the tabs that stand over the feed.
    expect(document.querySelector(".pnx-new")?.parentElement).toHaveClass("sc-tabs");
  });

  it("dims nothing within the hour, nor what was new as the page is loaded again", async () => {
    await visited(undefined, 5 * MINUTE);
    await open();
    expect(old()).toEqual([]);

    vi.setSystemTime(YESTERDAY + DAY);
    arrived(2);
    await open();
    await see([8_014, 8_013]);
    await open();

    expect(old()).toEqual([8_012, 8_011, 8_010, 8_009]);
    expect(count()).toBe("2 new since yesterday");
  });

  it("keeps a work seen on an earlier visit with that visit, though it is seen again", async () => {
    await visited();
    await open();
    await see([8_012]);
    await open();
    expect(old()).toContain(8_012);
  });

  it("begins another in a page left open, once the hour is over and it is looked at", async () => {
    await visited();
    await open();
    await see(ids(WORKS.slice(0, 6)));
    await vi.advanceTimersByTimeAsync(VISIT_GOES_ON + MINUTE);
    expect(count()).toBe("Nothing new since yesterday at 21:40");

    window.dispatchEvent(new Event("pointermove"));
    await settle();

    expect(count()).toBe("Nothing new since 21:40");
  });

  it("leaves a stretch that was skipped new", async () => {
    await visited([8_012, 8_007]);
    await open();

    expect(old()).toEqual([8_012, 8_007]);
    expect(marks()).toHaveLength(1);
    expect(count()).toBe("Nothing new since yesterday at 21:40");
  });

  it("does not take for seen what is in the window of a hidden tab, until it is shown", async () => {
    hidden = true;
    await open();
    await see([8_012]);
    expect(await keys()).toEqual([]);

    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(1_000);
    // The list is read only now, and its thumbnails are watched from now on.
    await see([8_012]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await keys()).toContain("pixivNhanced.feed.seen.8012");
  });

  it("takes for seen what the preview shows, and not what lies behind it", async () => {
    const { feed, preview } = await open();
    preview.open = true;
    await see([8_012, 8_011]);
    await feed.showed("8009", null);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await keys()).toEqual([
      "pixivNhanced.feed.visit",
      "pixivNhanced.feed.seen.8009",
    ]);

    preview.open = false;
    feed.uncovered();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await keys()).toContain("pixivNhanced.feed.seen.8012");
  });
});

describe("the pages of the feed", () => {
  it("are counted together, until an old work is come to", async () => {
    await visited();
    arrived(8);
    await open();
    expect(count()).toBe("More than 6 new");
    expect(old()).toEqual([]);

    await goTo("2");
    expect(count()).toBe("8 new since yesterday");
    expect(marks().map(([id]) => id)).toEqual([8_012]);

    // The address is the first page's before its list is there.
    await goTo("1");
    expect(count()).toBe("8 new since yesterday");
  });

  it("are not counted as all there is where the first was not seen", async () => {
    await visited();
    arrived(8);
    await open({ path: `${PIXIV_FEED_PATH}?p=2` });
    expect(count()).toBe("More than 2 new");

    await open({ path: `${PIXIV_FEED_PATH}?p=3` });
    expect(old()).toEqual([8_008, 8_007]);
    expect(count()).toBeNull();
  });

  it("of its R-18 one and under a language too, and of no other list", async () => {
    pixiv.feed = pixiv.feed.map((page) =>
      page.map((work) => ({ ...work, xRestrict: 1 })),
    );
    await visited();
    await open({ path: PIXIV_R18_FEED_PATH });
    expect(old()).toHaveLength(6);
    await open({ path: `/en${PIXIV_FEED_PATH}` });
    expect(old()).toHaveLength(6);

    // pixiv goes to My pixiv without a load, and keeps the tabs.
    window.history.pushState(null, "", "/mypixiv_new_illust.php");
    document.body.append(document.createElement("i"));
    await settle();
    expect([old(), marks(), count()]).toEqual([[], [], null]);
  });

  it("have their marks again where pixiv draws the list anew", async () => {
    await visited();
    arrived(1);
    await open();
    const before = [old(), marks(), count()];
    expect(before[0]).toHaveLength(5);

    const list = document.querySelector(".sc-list ul") as Element;
    for (const item of list.children)
      for (const name of item.getAttributeNames())
        if (name.startsWith("data-")) item.removeAttribute(name);
    list.replaceWith(list.cloneNode(true));
    document.querySelector(".pnx-new")?.remove();
    await settle();

    expect([old(), marks(), count()]).toEqual(before);
  });
});

describe("the preview over the feed", () => {
  it("says once that the new works end, as it goes on from the last one", async () => {
    await visited();
    arrived(2);
    const { feed } = await open();
    const said = () =>
      [...document.querySelectorAll(".pnx-toast")].map((toast) => toast.textContent);

    await feed.showed("8014", null);
    await feed.showed("8013", "8014");
    expect(said()).toEqual([]);
    await feed.showed("8012", "8013");
    expect(said()).toEqual(["That was the last new work."]);
    await feed.showed("8013", null);
    await feed.showed("8012", "8013");
    expect(said()).toHaveLength(1);
  });

  it("does not say it between old works, or past a skipped one further down", async () => {
    await visited([8_012, 8_010]);
    const { feed } = await open();
    await feed.showed("8011", "8012");
    await feed.showed("8010", "8011");
    expect(document.querySelector(".pnx-toast")).toBeNull();
  });
});

describe("what is kept and drawn", () => {
  it.each([{ signedIn: false }, { privateWindow: true }, { leftOff: false }])(
    "is nothing with %j",
    async (how) => {
      await visited();
      const before = await fakeBrowser.storage.local.get(null);
      await open(how);
      // Nothing is watched, so nothing is seen.
      expect(view.watched()).toEqual([]);
      window.dispatchEvent(new Event("pointermove"));
      window.dispatchEvent(new Event("pagehide"));
      await vi.advanceTimersByTimeAsync(2_000);

      expect([old(), marks(), count()]).toEqual([[], [], null]);
      expect(await fakeBrowser.storage.local.get(null)).toEqual(before);
    },
  );

  it("goes at once where the setting is turned off, and is back as it was", async () => {
    await visited();
    const { feed, kept } = await open();
    expect(old()).toHaveLength(6);

    kept.leftOff = false;
    feed.refresh();
    expect([old(), marks(), count()]).toEqual([[], [], null]);

    kept.leftOff = true;
    feed.refresh();
    await settle();
    expect(old()).toHaveLength(6);
    expect(count()).toBe("Nothing new since yesterday at 21:40");
  });

  it("is forgotten in an open page too, whose next look is a first visit", async () => {
    await visited();
    await open();
    await see([8_012]);
    await forgetSeen();
    await settle();
    expect([old(), marks(), count()]).toEqual([[], [], null]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await keys()).toEqual([]);

    window.dispatchEvent(new Event("pointermove"));
    await settle();
    expect([old(), count()]).toEqual([[], null]);
  });

  it("follows a visit that another tab began", async () => {
    await visited();
    await open();
    await see(ids(WORKS.slice(0, 6)));
    await vi.advanceTimersByTimeAsync(1_000);
    arrived(1);

    const began = Date.now() + 2 * VISIT_GOES_ON;
    vi.setSystemTime(began);
    await fakeBrowser.storage.local.set({
      "pixivNhanced.feed.visit": {
        began,
        last: began,
        before: new Date(2027, 0, 1, 21, 45).getTime(),
      },
    });
    await settle();
    expect(marks()).toEqual([[8_012, "You were here today at 21:45"]]);
  });
});
