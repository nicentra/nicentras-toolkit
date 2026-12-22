import { afterEach, describe, expect, it } from "vitest";
import {
  PIXIV_ACCOUNT,
  PIXIV_TOKEN,
  PIXIV_WORK,
  type PixivRequest,
  standInPixiv,
} from "../../../test/pixiv";
import { showPixiv } from "../../../test/pixiv-page";
import { share, stateOf, type Times, undo } from "./steps";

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
