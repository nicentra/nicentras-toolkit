import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PIXIV_ACCOUNT,
  PIXIV_TOKEN,
  PIXIV_WORK,
  type PixivRequest,
  standInPixiv,
} from "../../../test/pixiv";
import { PIXIV_FEED_PATH } from "../../../test/pixiv-list";
import { showPixiv } from "../../../test/pixiv-page";
import { heartOf, thumbnails } from "./preview/list";
import { pressHeart, setBookmark, share, stateOf, type Times, undo } from "./steps";

/** Quick, as the stand-in answers at once. */
const TIMES: Times = { step: 1_000, look: 5, ask: 10, again: 100 };
/** Quicker, where pixiv is not to say it is done. */
const SHORT: Times = { ...TIMES, step: 250 };

const ID = String(PIXIV_WORK.id);

let stop: () => void = () => undefined;
afterEach(() => stop());

/** The writes pixiv was sent, by their path, and the headers they carried. */
function writesOf(pixiv: ReturnType<typeof standInPixiv>) {
  const writes: PixivRequest[] = [];
  const answer = pixiv.answer;
  pixiv.answer = (request) => {
    if (request.method === "POST") writes.push(request);
    return answer(request);
  };
  return writes;
}

describe("sharing a work", () => {
  it("bookmarks it by pixiv's request and follows the artist by pixiv's button", async () => {
    const pixiv = standInPixiv();
    const writes = writesOf(pixiv);
    stop = showPixiv(pixiv);

    expect(await share(document, ID, { follows: true }, TIMES)).toEqual({
      bookmark: "done",
      follow: "done",
      artist: PIXIV_WORK.userName,
    });
    expect(pixiv.done).toEqual([
      { action: "bookmark", id: PIXIV_WORK.id },
      { action: "follow", userId: PIXIV_WORK.userId },
    ]);
    // The bookmark is the tool's request, with the page's token and account,
    // as pixiv's own; the follow is the page's own, which its button sends.
    expect(writes.map(({ path }) => path)).toEqual([
      "/ajax/illusts/bookmarks/add",
      "/bookmark_add.php",
    ]);
    expect(writes[0]?.headers).toMatchObject({
      "x-csrf-token": PIXIV_TOKEN,
      "x-user-id": PIXIV_ACCOUNT,
    });
    expect(JSON.parse(writes[0]?.body ?? "")).toEqual({
      illust_id: ID,
      restrict: 0,
      comment: "",
      tags: [],
    });
  });

  it("bookmarks by pixiv's own heart where it is given one to click, which pixiv then fills", async () => {
    const pixiv = standInPixiv();
    const writes = writesOf(pixiv);
    stop = showPixiv(pixiv);

    expect(
      await share(
        document,
        ID,
        { follows: false, press: pressHeart(document, ID) },
        TIMES,
      ),
    ).toMatchObject({ bookmark: "done" });

    expect(pixiv.done).toEqual([{ action: "bookmark", id: PIXIV_WORK.id }]);
    // The page's own request, which names no account as the tool's does.
    expect(writes).toHaveLength(1);
    expect(writes[0]?.headers).not.toHaveProperty("x-user-id");
    expect(document.querySelector(".gtm-main-bookmark")).toBeNull();
  });

  it("asks pixiv itself where a click on the heart did nothing", async () => {
    const pixiv = standInPixiv();
    const writes = writesOf(pixiv);
    // pixiv's code is not running yet, and takes no click.
    stop = showPixiv(pixiv, { behaviour: { readyAfter: 60_000 } });

    expect(
      await share(
        document,
        ID,
        { follows: false, press: pressHeart(document, ID) },
        TIMES,
      ),
    ).toMatchObject({ bookmark: "done" });

    expect(pixiv.done).toEqual([{ action: "bookmark", id: PIXIV_WORK.id }]);
    expect(writes[0]?.headers).toHaveProperty("x-user-id", PIXIV_ACCOUNT);
  });

  it("clicks no heart of a work bookmarked, nor of another work than the one shared", () => {
    stop = showPixiv(standInPixiv());
    const clicked = vi.fn();
    document.querySelector(".gtm-main-bookmark")?.addEventListener("click", clicked);

    expect(pressHeart(document, ID)(true)).toBeNull();
    // pixiv went on to another work meanwhile, without a load.
    expect(pressHeart(document, "90000002")(false)).toBeNull();
    expect(clicked).not.toHaveBeenCalled();

    expect(pressHeart(document, ID)(false)).not.toBeNull();
    expect(clicked).toHaveBeenCalledOnce();
  });

  it("does nothing that is so already, and never clicks Follow of an artist followed", async () => {
    const pixiv = standInPixiv({
      bookmarked: [PIXIV_WORK.id],
      following: [PIXIV_WORK.userId],
    });
    stop = showPixiv(pixiv);

    expect(await share(document, ID, { follows: true }, TIMES)).toEqual({
      bookmark: "already",
      follow: "already",
      artist: PIXIV_WORK.userName,
    });
    expect(pixiv.done).toEqual([]);
    expect(pixiv.following).toContain(PIXIV_WORK.userId);
  });

  it("bookmarks alone where the follow is turned off", async () => {
    const pixiv = standInPixiv();
    stop = showPixiv(pixiv);

    expect(await share(document, ID, { follows: false }, TIMES)).toMatchObject({
      bookmark: "done",
      follow: "off",
    });
    expect(pixiv.done).toEqual([{ action: "bookmark", id: PIXIV_WORK.id }]);
  });

  it("reads pixiv's data, not its words: in Japanese, under a language's address", async () => {
    const pixiv = standInPixiv({ lang: "ja" });
    stop = showPixiv(pixiv, { path: `/ja/artworks/${ID}` });
    expect(document.body.textContent).toContain("フォローする");

    expect(await share(document, ID, { follows: true }, TIMES)).toMatchObject({
      bookmark: "done",
      follow: "done",
    });
    expect(document.body.textContent).toContain("フォロー中");
  });

  it("asks pixiv whether the artist is followed as its button turns, whatever its own timers would wait for", async () => {
    stop = showPixiv(standInPixiv());
    // Firefox slows the timers of a hidden page down: here none comes in the test.
    const never = 60_000;

    expect(
      await share(
        document,
        ID,
        { follows: true },
        { step: never, look: never, ask: never, again: never },
      ),
    ).toMatchObject({ bookmark: "done", follow: "done" });
  });

  it("clicks Follow again where pixiv's code did not take the first click", async () => {
    const pixiv = standInPixiv();
    stop = showPixiv(pixiv, { behaviour: { readyAfter: 60 } });

    expect(await share(document, ID, { follows: true }, TIMES)).toMatchObject({
      follow: "done",
    });
    expect(pixiv.done).toContainEqual({ action: "follow", userId: PIXIV_WORK.userId });
  });

  it("says a step pixiv did not show done in time, and still runs the next", async () => {
    const pixiv = standInPixiv({ ignore: ["bookmark"] });
    stop = showPixiv(pixiv);

    expect(await share(document, ID, { follows: true }, SHORT)).toMatchObject({
      bookmark: "slow",
      follow: "done",
    });
  });

  it("says a follow pixiv did not show done in time", async () => {
    const pixiv = standInPixiv({ ignore: ["follow"] });
    stop = showPixiv(pixiv);

    expect(await share(document, ID, { follows: true }, SHORT)).toMatchObject({
      bookmark: "done",
      follow: "slow",
    });
  });

  it("says where pixiv's page has no Follow button", async () => {
    const pixiv = standInPixiv();
    stop = showPixiv(pixiv);
    document.querySelector('button[data-click-label="follow"]')?.remove();

    expect(await share(document, ID, { follows: true }, SHORT)).toMatchObject({
      bookmark: "done",
      follow: "missing",
    });
  });

  it("says where pixiv refused the bookmark", async () => {
    const pixiv = standInPixiv();
    stop = showPixiv(pixiv);
    const data = document.getElementById("__NEXT_DATA__");
    if (data)
      data.textContent = (data.textContent ?? "").replace(PIXIV_TOKEN, "a stale one");

    expect(await share(document, ID, { follows: false }, SHORT)).toMatchObject({
      bookmark: "refused",
    });
    expect(pixiv.refused).toEqual(["/ajax/illusts/bookmarks/add"]);
  });

  it("does nothing signed out, and asks pixiv nothing", async () => {
    const pixiv = standInPixiv();
    stop = showPixiv(pixiv, { signedIn: false });

    expect(await share(document, ID, { follows: true }, TIMES)).toEqual({
      signedOut: true,
    });
    expect(pixiv.done).toEqual([]);
    expect(pixiv.asked.filter(({ path }) => path.startsWith("/ajax/illust"))).toEqual(
      [],
    );
  });

  it("says where the page is none it reads, or pixiv gives no such work", async () => {
    const pixiv = standInPixiv();
    stop = showPixiv(pixiv);

    expect(await share(document, "9999", { follows: true }, TIMES)).toEqual({
      gone: true,
    });
    document.getElementById("__NEXT_DATA__")?.remove();
    expect(await share(document, ID, { follows: true }, TIMES)).toEqual({
      unread: true,
    });
    expect(pixiv.done).toEqual([]);
  });
});

describe("taking a share back", () => {
  it("takes the bookmark back, by pixiv's request, and leaves the follow", async () => {
    const pixiv = standInPixiv({
      bookmarked: [PIXIV_WORK.id],
      following: [PIXIV_WORK.userId],
    });
    stop = showPixiv(pixiv);

    expect(await undo(document, ID, TIMES)).toEqual({ bookmark: "done" });
    expect(pixiv.done).toEqual([{ action: "unbookmark", id: PIXIV_WORK.id }]);
    expect(pixiv.following).toContain(PIXIV_WORK.userId);
  });

  it("says where it was not bookmarked", async () => {
    const pixiv = standInPixiv();
    stop = showPixiv(pixiv);

    expect(await undo(document, ID, TIMES)).toEqual({ bookmark: "already" });
    expect(pixiv.done).toEqual([]);
  });

  it("does nothing signed out", async () => {
    const pixiv = standInPixiv({ bookmarked: [PIXIV_WORK.id] });
    stop = showPixiv(pixiv, { signedIn: false });

    expect(await undo(document, ID, TIMES)).toEqual({ signedOut: true });
    expect(pixiv.bookmarks.has(PIXIV_WORK.id)).toBe(true);
  });
});

describe("what pixiv says of a work", () => {
  it("is whether it is bookmarked, and its artist", async () => {
    const pixiv = standInPixiv({ bookmarked: [PIXIV_WORK.id] });
    stop = showPixiv(pixiv);

    expect(await stateOf(document, ID)).toEqual({
      bookmarked: true,
      artist: PIXIV_WORK.userName,
    });
  });

  it("is not bookmarked signed out, without asking", async () => {
    const pixiv = standInPixiv({ bookmarked: [PIXIV_WORK.id] });
    stop = showPixiv(pixiv, { signedIn: false });

    expect(await stateOf(document, ID)).toEqual({ bookmarked: false, artist: null });
    expect(pixiv.asked.map(({ path }) => path)).toEqual([`/artworks/${ID}`]);
  });

  it("is nothing where pixiv gives no such work", async () => {
    stop = showPixiv(standInPixiv());

    expect(await stateOf(document, "9999")).toBeNull();
  });
});

describe("a bookmark from a list", () => {
  const WORK = "9101";
  /** The feed's first thumbnail, and its heart as pixiv draws it. */
  const thumbnail = () => thumbnails()[0] as HTMLAnchorElement;
  const drawnFull = () => heartOf(thumbnail(), WORK)?.full;
  /** A click on pixiv's own heart, as the preview makes it. */
  const press = (bookmarked: boolean) => {
    const heart = heartOf(thumbnail(), WORK);
    if (!heart || heart.button.disabled || heart.full !== bookmarked) return null;
    heart.button.click();
    return heart.button;
  };

  it("is a click on pixiv's own heart, which the list then shows, and back", async () => {
    const pixiv = standInPixiv();
    const writes = writesOf(pixiv);
    stop = showPixiv(pixiv, { path: PIXIV_FEED_PATH });

    expect(await setBookmark(document, WORK, true, { press, times: TIMES })).toEqual({
      bookmark: "done",
    });
    await vi.waitFor(() => expect(drawnFull()).toBe(true));
    expect(await setBookmark(document, WORK, false, { press, times: TIMES })).toEqual({
      bookmark: "done",
    });
    await vi.waitFor(() => expect(drawnFull()).toBe(false));

    // pixiv's requests alone: none of them is the tool's, which says its account.
    expect(writes.map(({ path }) => path)).toEqual([
      "/ajax/illusts/bookmarks/add",
      "/ajax/illusts/bookmarks/delete",
    ]);
    expect(writes.some(({ headers }) => "x-user-id" in headers)).toBe(false);
  });

  it("is the tool's own request where pixiv's heart does not take the click", async () => {
    const pixiv = standInPixiv();
    const writes = writesOf(pixiv);
    stop = showPixiv(pixiv, { path: PIXIV_FEED_PATH });
    const deaf = document.createElement("button");

    expect(
      await setBookmark(document, WORK, true, { press: () => deaf, times: TIMES }),
    ).toEqual({ bookmark: "done" });
    expect(writes).toHaveLength(1);
    expect(writes[0]?.headers["x-user-id"]).toBe(PIXIV_ACCOUNT);
  });

  it("waits for pixiv's heart while that is off, and asks nothing beside it", async () => {
    const pixiv = standInPixiv();
    const writes = writesOf(pixiv);
    stop = showPixiv(pixiv, { path: PIXIV_FEED_PATH });
    const busy = document.createElement("button");
    busy.disabled = true;

    expect(
      await setBookmark(document, WORK, true, { press: () => busy, times: SHORT }),
    ).toEqual({ bookmark: "slow" });
    expect(writes).toEqual([]);
  });

  it("clicks nothing where the work is so already", async () => {
    const pixiv = standInPixiv({ bookmarked: [9101] });
    stop = showPixiv(pixiv, { path: PIXIV_FEED_PATH });
    const pressed = vi.fn(press);

    expect(
      await setBookmark(document, WORK, true, { press: pressed, times: TIMES }),
    ).toEqual({ bookmark: "already" });
    expect(pressed).not.toHaveBeenCalled();
  });
});
