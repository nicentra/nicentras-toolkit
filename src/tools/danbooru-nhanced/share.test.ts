import { beforeEach, describe, expect, it, vi } from "vitest";
import { promised } from "../../test/browser";
import { danbooruApi } from "../../test/danbooru-api";
import { stubDanbooru } from "../../test/danbooru-fetch";
import { shareOnX } from "../twitter-nhanced/on-x";
import { shareOnPixiv } from "./pixiv";
import * as settings from "./settings";
import { pixivEnd, sharePost, WAITING } from "./share";

vi.mock("../twitter-nhanced/on-x", () => ({ shareOnX: vi.fn() }));
vi.mock("./pixiv", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./pixiv")>()),
  shareOnPixiv: vi.fn(),
}));

const ON_PIXIV = 1001;
const ON_X = 1002;
const ELSEWHERE = 2001;
const OUTSIDE = "firefox-default";

beforeEach(() => {
  // Firefox lets the extension into pixiv.
  vi.spyOn(promised.permissions, "contains").mockResolvedValue(true);
  // Each share's turn comes at once in the hidden tab.
  vi.mocked(shareOnX).mockImplementation(async (_, __, turn) => {
    turn?.begins?.();
    return {
      shared: {
        signedOut: false,
        like: "done",
        repost: "done",
        follow: "done",
        name: "made_up_artist",
      },
    };
  });
  vi.mocked(shareOnPixiv).mockImplementation(async (_, __, ___, turn) => {
    turn?.begins?.();
    return { bookmark: "done", follow: "done", artist: "Made-up Painter" };
  });
});

/** What a share says of its turn in the hidden tab. */
const TURN = { waiting: expect.any(Function), begins: expect.any(Function) };

/** Share `post` from a tab of `store`: what came of it, and each step said. */
async function shared(
  post: number,
  { undo = false, store = OUTSIDE }: { undo?: boolean; store?: string | null } = {},
) {
  const steps: string[] = [];
  const end = await sharePost(
    { post, undo },
    { store: store ?? undefined, step: (words) => steps.push(words) },
  );
  return { end, steps };
}

describe("a post's source shared from the preview", () => {
  it("asks Danbooru for the source, without the browser's cookies", async () => {
    const { asked } = stubDanbooru();

    await shared(ON_X);

    expect(asked).toEqual([
      expect.objectContaining({ method: "GET", credentials: "omit" }),
    ]);
    expect(asked[0]?.url.href).toBe(
      "https://danbooru.donmai.us/posts/1002.json?only=id,source,pixiv_id",
    );
  });

  it("goes by the source Danbooru gives, whatever the page shows", async () => {
    const api = danbooruApi();
    const post = api.posts.get(ON_X);
    if (post) post.source = "https://x.com/someone_else/status/1870000000000000042";
    stubDanbooru({ api });

    await shared(ON_X);

    expect(shareOnX).toHaveBeenCalledExactlyOnceWith(
      "1870000000000000042",
      false,
      TURN,
    );
  });

  it("shares a post on Twitter through Twitter nHanced, and says each step", async () => {
    stubDanbooru();

    expect(await shared(ON_X)).toEqual({
      end: {
        words:
          "Copied the link, liked and retweeted on Twitter, and followed @made_up_artist.",
        shared: true,
      },
      steps: [
        "Asking Danbooru for the post's source…",
        "Liking and retweeting on Twitter…",
      ],
    });
    expect(shareOnX).toHaveBeenCalledExactlyOnceWith(
      "1870000000000000001",
      false,
      TURN,
    );
  });

  it("says that it waits for the share before it, then what it does once its turn comes", async () => {
    stubDanbooru();
    vi.mocked(shareOnX).mockImplementation(async (_, __, turn) => {
      turn?.waiting?.();
      turn?.begins?.();
      return { shared: { signedOut: true } };
    });

    const { steps } = await shared(ON_X);

    expect(steps).toEqual([
      "Asking Danbooru for the post's source…",
      WAITING,
      "Liking and retweeting on Twitter…",
    ]);
    expect(WAITING).toBe("Waiting for the share before it…");
  });

  it("takes a share on Twitter back", async () => {
    stubDanbooru();
    vi.mocked(shareOnX).mockImplementation(async (_, __, turn) => {
      turn?.begins?.();
      return { undone: { signedOut: false, like: "done", repost: "done" } };
    });

    const { end, steps } = await shared(ON_X, { undo: true });

    expect(end.shared).toBe(false);
    expect(steps.at(-1)).toBe("Taking the share back on Twitter…");
    expect(shareOnX).toHaveBeenCalledExactlyOnceWith("1870000000000000001", true, TURN);
  });

  it.each([
    [
      { slow: true } as const,
      "Twitter did not show the post in time, so nothing was done there.",
    ],
    [
      { notShown: true } as const,
      "Twitter did not show the post: it may be gone, or hidden from you. Nothing was done there.",
    ],
  ])("says where Twitter did not do it (%o)", async (answer, words) => {
    stubDanbooru();
    vi.mocked(shareOnX).mockResolvedValue(answer);

    await expect(shared(ON_X)).rejects.toThrow(`Copied the link. ${words}`);
  });

  it("is not pressed where Twitter is signed out", async () => {
    stubDanbooru();
    vi.mocked(shareOnX).mockResolvedValue({ shared: { signedOut: true } });

    expect((await shared(ON_X)).end.shared).toBe(false);
  });

  it("bookmarks a work on pixiv, with the follow as the setting says", async () => {
    stubDanbooru();
    await settings.setSome({ followOnPixiv: false });

    const { end, steps } = await shared(ON_PIXIV);

    expect(shareOnPixiv).toHaveBeenCalledExactlyOnceWith(
      9001,
      { undo: false, follow: false },
      undefined,
      TURN,
    );
    expect(end).toEqual({
      words: "Copied the link, bookmarked on pixiv, and followed Made-up Painter.",
      shared: true,
    });
    expect(steps.at(-1)).toBe("Bookmarking on pixiv…");
  });

  it("does nothing on pixiv where Firefox does not let the extension in, and says so", async () => {
    stubDanbooru();
    const asked = vi.spyOn(promised.permissions, "contains").mockResolvedValue(false);

    await expect(shared(ON_PIXIV)).rejects.toThrow(
      "Copied the link. Firefox does not let the extension into pixiv, so nothing was done there: allow it in the extension's permissions, in about:addons.",
    );
    expect(asked).toHaveBeenCalledWith({ origins: ["https://www.pixiv.net/*"] });
    expect(shareOnPixiv).not.toHaveBeenCalled();
  });

  it("shares nothing of a source elsewhere", async () => {
    stubDanbooru();

    await expect(shared(ELSEWHERE)).rejects.toThrow(
      "Copied the link. The post's source is on neither Twitter nor pixiv: there is nothing to share.",
    );
    expect(shareOnX).not.toHaveBeenCalled();
    expect(shareOnPixiv).not.toHaveBeenCalled();
  });

  it.each([
    ["a container", "firefox-container-2"],
    ["a private window", "firefox-private"],
    ["no store it says", null],
  ])("does nothing for a tab of %s, not even ask Danbooru", async (_, store) => {
    const { asked } = stubDanbooru();

    await expect(shared(ON_X, { store })).rejects.toThrow(
      "Copied the link. Sharing works from tabs outside containers and private windows, so nothing else was done.",
    );
    expect(asked).toEqual([]);
    expect(shareOnX).not.toHaveBeenCalled();
  });

  it("does nothing where Danbooru does not give the source", async () => {
    stubDanbooru({
      refuse: { match: () => true, status: 500, message: "Internal Server Error" },
    });

    await expect(shared(ON_X, { undo: true })).rejects.toThrow(
      /^Danbooru did not give the post's source, so nothing else was done\.$/,
    );
    expect(shareOnX).not.toHaveBeenCalled();
  });

  it("does nothing where Danbooru gives another post", async () => {
    stubDanbooru();

    await expect(shared(404_404)).rejects.toThrow(
      "Danbooru did not give the post's source",
    );
  });
});

describe("what came of it on pixiv", () => {
  it.each([
    [
      { bookmark: "already", follow: "already", artist: "A" } as const,
      "Copied the link. It was bookmarked on pixiv already. You follow A on pixiv already.",
      true,
    ],
    [
      { bookmark: "done", follow: "off", artist: "A" } as const,
      "Copied the link and bookmarked on pixiv.",
      true,
    ],
    [
      { bookmark: "refused", follow: "done", artist: "A" } as const,
      "Copied the link and followed A on pixiv. Not bookmarked: pixiv refused it.",
      false,
    ],
    [
      { bookmark: "done", follow: "unclear", artist: null } as const,
      "Copied the link and bookmarked on pixiv. The artist was not followed: pixiv's button said neither Follow nor Following, so it was left alone.",
      true,
    ],
  ])("is said in words (%o)", (end, words, isShared) => {
    expect(pixivEnd(end, false)).toEqual({ words, shared: isShared });
  });

  it.each([
    [
      { bookmark: "done", follow: "off", artist: "A" } as const,
      "Took back the bookmark on pixiv.",
      false,
    ],
    [
      { bookmark: "already", follow: "off", artist: "A" } as const,
      "It was not bookmarked on pixiv.",
      false,
    ],
    [
      { bookmark: "slow", follow: "off", artist: "A" } as const,
      "The bookmark was not taken back: pixiv did not answer in time.",
      true,
    ],
  ])("is said in words, taken back (%o)", (end, words, isShared) => {
    expect(pixivEnd(end, true)).toEqual({ words, shared: isShared });
  });

  it.each([
    [{ slow: true } as const, "pixiv did not show the work in time"],
    [{ elsewhere: true } as const, "pixiv led to another page"],
    [{ unread: true } as const, "pixiv's page could not be read"],
    [
      { signedOut: true } as const,
      "pixiv is signed out in Firefox's tabs outside containers",
    ],
    [{ gone: true } as const, "pixiv shows no such work"],
  ])("says what stood in the way (%o)", (end, words) => {
    expect(() => pixivEnd(end, false)).toThrow(`Copied the link. ${words}`);
    expect(() => pixivEnd(end, true)).toThrow(new RegExp(`^${words}`));
  });
});
