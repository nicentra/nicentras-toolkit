import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PIXIV_FEED_PATH,
  type PixivStandIn,
  standInPixiv,
} from "../../../../test/pixiv";
import { showPixiv } from "../../../../test/pixiv-page";
import { createWorkStore } from "./work-store";

const TIMES = { step: 300, look: 5, ask: 10, again: 50 };

let stop: () => void = () => undefined;
afterEach(() => stop());

function onFeed(pixiv: PixivStandIn = standInPixiv(), { signedIn = true } = {}) {
  stop = showPixiv(pixiv, { path: PIXIV_FEED_PATH, signedIn });
  const store = createWorkStore({ times: TIMES });
  return { pixiv, store };
}

const asked = (pixiv: PixivStandIn, path: string) =>
  pixiv.asked.filter((request) => request.path === path).length;

describe("what the preview knows of a work", () => {
  it("is asked of pixiv once, its images too where it has more than one", async () => {
    const { pixiv, store } = onFeed();

    await Promise.all([store.load("9102"), store.load("9102")]);
    await store.load("9102");
    expect(asked(pixiv, "/ajax/illust/9102")).toBe(1);
    expect(store.pictures("9102")).toBeUndefined();
    expect(await store.loadPictures("9102")).toHaveLength(5);
    await store.loadPictures("9102");
    expect(asked(pixiv, "/ajax/illust/9102/pages")).toBe(1);

    await store.load("9101");
    expect(await store.loadPictures("9101")).toEqual([store.get("9101")?.first]);
    expect(asked(pixiv, "/ajax/illust/9101/pages")).toBe(0);
  });

  it("is asked again where pixiv gave none", async () => {
    const { pixiv, store } = onFeed();
    const answer = pixiv.answer;
    pixiv.answer = () => ({ status: 500, type: "text/plain", body: "" });
    expect(await store.load("9101")).toBeNull();

    pixiv.answer = answer;
    expect(await store.load("9101")).toMatchObject({ id: "9101" });
  });
});

describe("a bookmark", () => {
  it("shows at once, and stays once pixiv took it", async () => {
    const { pixiv, store } = onFeed();
    const changed = vi.fn();
    store.onChange = changed;
    await store.load("9101");
    expect(store.bookmark("9101")).toEqual({ bookmarked: false, count: 5359 });

    const end = store.setBookmark("9101", true);
    expect(store.bookmark("9101")).toEqual({ bookmarked: true, count: 5360 });
    expect(changed).toHaveBeenCalledOnce();

    expect(await end).toEqual({ bookmark: "done" });
    expect(store.bookmark("9101")).toEqual({ bookmarked: true, count: 5360 });
    expect(pixiv.done).toEqual([{ action: "bookmark", id: 9101 }]);
  });

  it("is taken back where pixiv never shows it", async () => {
    const { store } = onFeed(standInPixiv({ ignore: ["bookmark"] }));
    await store.load("9101");

    expect(await store.setBookmark("9101", true)).toEqual({ bookmark: "slow" });
    expect(store.bookmark("9101")).toEqual({ bookmarked: false, count: 5359 });
  });

  it("made and taken back at once is done one after the other", async () => {
    const { pixiv, store } = onFeed();
    await store.load("9101");

    const made = store.setBookmark("9101", true);
    const back = store.setBookmark("9101", false);
    expect(store.bookmark("9101")).toEqual({ bookmarked: false, count: 5359 });
    await Promise.all([made, back]);

    expect(pixiv.done).toEqual([
      { action: "bookmark", id: 9101 },
      { action: "unbookmark", id: 9101 },
    ]);
    expect(store.bookmark("9101")).toEqual({ bookmarked: false, count: 5359 });
  });

  it("is asked anew where pixiv's own heart turned since the work was seen", async () => {
    const { pixiv, store } = onFeed();
    await store.load("9101");
    store.sawHeart("9101", false);
    store.sawHeart("9101", false);
    expect(asked(pixiv, "/ajax/illust/9101")).toBe(1);

    // The owner clicked the heart in the list, with the preview closed.
    pixiv.bookmarks.set(9101, "77");
    store.sawHeart("9101", true);

    await vi.waitFor(() => expect(store.bookmark("9101")?.bookmarked).toBe(true));
    store.sawHeart("9101", true);
    expect(asked(pixiv, "/ajax/illust/9101")).toBe(2);
  });

  it("does nothing signed out", async () => {
    const { pixiv, store } = onFeed(undefined, { signedIn: false });
    expect(store.signedIn).toBe(false);

    expect(await store.setBookmark("9101", true)).toEqual({ signedOut: true });
    expect(pixiv.done).toEqual([]);
  });
});
