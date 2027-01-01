import { beforeEach, describe, expect, it, vi } from "vitest";
import { danbooruApi } from "../../test/danbooru-api";
import { stubDanbooru } from "../../test/danbooru-fetch";
import { shareOnPixiv } from "../pixiv-nhanced/on-pixiv";
import { shareOnX } from "../twitter-nhanced/on-x";
import { sharePost, WAITING } from "./share";

vi.mock("../twitter-nhanced/on-x", () => ({ shareOnX: vi.fn() }));
vi.mock("../pixiv-nhanced/on-pixiv", () => ({ shareOnPixiv: vi.fn() }));

const ON_PIXIV = 1001;
const ON_X = 1002;
const ELSEWHERE = 2001;
const OUTSIDE = "firefox-default";

beforeEach(() => {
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
  vi.mocked(shareOnPixiv).mockImplementation(async (_, __, turn) => {
    turn?.begins?.();
    return { shared: { bookmark: "done", follow: "done", artist: "Made-up Painter" } };
  });
});

/** What a share says of its turn in the hidden tab. */
const TURN = { waiting: expect.any(Function), begins: expect.any(Function) };
/** The same of a share on Twitter, whose page says each step as it begins. */
const ON_X_TURN = { ...TURN, step: expect.any(Function) };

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
      ON_X_TURN,
    );
  });

  it("shares a post on Twitter through Twitter nHanced, and says each step as its page begins it", async () => {
    stubDanbooru();
    vi.mocked(shareOnX).mockImplementation(async (_, __, turn) => {
      turn?.begins?.();
      for (const step of ["like", "repost", "follow"] as const) turn?.step?.(step);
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

    expect(await shared(ON_X)).toEqual({
      end: {
        words:
          "Copied the link, liked and retweeted on Twitter, and followed @made_up_artist.",
        shared: true,
        fellShort: false,
      },
      steps: [
        "Asking Danbooru for the post's source…",
        "Opening the post on Twitter…",
        "Liking…",
        "Retweeting…",
        "Following the poster…",
      ],
    });
    expect(shareOnX).toHaveBeenCalledExactlyOnceWith(
      "1870000000000000001",
      false,
      ON_X_TURN,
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
      "Opening the post on Twitter…",
    ]);
    expect(WAITING).toBe("Waiting for the share before it…");
  });

  it("takes a share on Twitter back", async () => {
    stubDanbooru();
    vi.mocked(shareOnX).mockImplementation(async (_, __, turn) => {
      turn?.begins?.();
      for (const step of ["like", "repost"] as const) turn?.step?.(step);
      return { undone: { signedOut: false, like: "done", repost: "done" } };
    });

    const { end, steps } = await shared(ON_X, { undo: true });

    expect(end).toMatchObject({ shared: false, fellShort: false });
    expect(steps.slice(-3)).toEqual([
      "Opening the post on Twitter…",
      "Taking back the like…",
      "Taking back the retweet…",
    ]);
    expect(shareOnX).toHaveBeenCalledExactlyOnceWith(
      "1870000000000000001",
      true,
      ON_X_TURN,
    );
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

  it("is not pressed where Twitter is signed out, and fell short", async () => {
    stubDanbooru();
    vi.mocked(shareOnX).mockResolvedValue({ shared: { signedOut: true } });

    expect((await shared(ON_X)).end).toMatchObject({ shared: false, fellShort: true });
  });

  it("fell short where a step on Twitter, or of its undo, was not done", async () => {
    stubDanbooru();
    const liked = { signedOut: false, like: "done", repost: "done" } as const;
    vi.mocked(shareOnX).mockResolvedValueOnce({
      shared: { ...liked, follow: "slow", name: "made_up_artist" },
    });
    vi.mocked(shareOnX).mockResolvedValueOnce({
      undone: { ...liked, repost: "missing" },
    });

    // Shared all the same: the follow is no part of what the button shows.
    expect((await shared(ON_X)).end).toMatchObject({ shared: true, fellShort: true });
    expect((await shared(ON_X, { undo: true })).end).toMatchObject({
      shared: true,
      fellShort: true,
    });
  });

  it("bookmarks a work on pixiv through Pixiv nHanced, and says each step in its words", async () => {
    stubDanbooru();

    const { end, steps } = await shared(ON_PIXIV);

    expect(shareOnPixiv).toHaveBeenCalledExactlyOnceWith("9001", false, TURN);
    expect(end).toEqual({
      words: "Copied the link, bookmarked on pixiv, and followed Made-up Painter.",
      shared: true,
      fellShort: false,
    });
    expect(steps.at(-1)).toBe("Bookmarking on pixiv…");
  });

  it.each([
    [{ bookmark: "already", follow: "already", artist: "A" } as const, true, false],
    [{ bookmark: "done", follow: "slow", artist: "A" } as const, true, true],
    [{ bookmark: "refused", follow: "done", artist: "A" } as const, false, true],
    [{ signedOut: true } as const, false, true],
    [{ gone: true } as const, false, true],
  ])(
    "is pressed on pixiv where the work is bookmarked, and fell short where a step was not done (%o)",
    async (answer, isShared, fellShort) => {
      stubDanbooru();
      vi.mocked(shareOnPixiv).mockResolvedValue({ shared: answer });

      expect((await shared(ON_PIXIV)).end).toMatchObject({
        shared: isShared,
        fellShort,
      });
    },
  );

  it.each([
    [{ bookmark: "done" } as const, "Took back the bookmark on pixiv.", false],
    [{ bookmark: "already" } as const, "It was not bookmarked on pixiv.", false],
    [
      { bookmark: "slow" } as const,
      "The bookmark was not taken back: pixiv did not answer in time.",
      true,
    ],
  ])("takes a share on pixiv back (%o)", async (answer, words, isShared) => {
    stubDanbooru();
    vi.mocked(shareOnPixiv).mockImplementation(async (_, __, turn) => {
      turn?.begins?.();
      return { undone: answer };
    });

    const { end, steps } = await shared(ON_PIXIV, { undo: true });

    // What was not bookmarked already is no failure; what still is, is one.
    expect(end).toEqual({ words, shared: isShared, fellShort: isShared });
    expect(steps.at(-1)).toBe("Taking the bookmark back on pixiv…");
    expect(shareOnPixiv).toHaveBeenCalledExactlyOnceWith("9001", true, TURN);
  });

  it.each([
    [
      { noLeave: true } as const,
      "Firefox does not let the extension into pixiv, so nothing was done there: allow it in the extension's permissions, in about:addons.",
    ],
    [
      { slow: true } as const,
      "pixiv did not show the work in time, so nothing was done there.",
    ],
    [
      { notShown: true } as const,
      "pixiv did not show the work: it may be gone, or hidden from you. Nothing was done there.",
    ],
  ])("says where pixiv did not do it (%o)", async (answer, words) => {
    stubDanbooru();
    vi.mocked(shareOnPixiv).mockResolvedValue(answer);

    await expect(shared(ON_PIXIV)).rejects.toThrow(`Copied the link. ${words}`);
    await expect(shared(ON_PIXIV, { undo: true })).rejects.toThrow(
      new RegExp(`^${words.replace(/[.()]/g, "\\$&")}$`),
    );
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
