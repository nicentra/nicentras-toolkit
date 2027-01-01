import { describe, expect, it } from "vitest";
import type { Shared } from "./page/steps";
import { fellShort, heartWords, sharedWords, undoneWords } from "./words";

const shared = (values: Partial<Extract<Shared, { bookmark: unknown }>>): Shared => ({
  bookmark: "done",
  follow: "done",
  artist: "Made-up Painter",
  ...values,
});

describe("whether a share, or its undo, fell short", () => {
  it.each([
    ["everything was done", shared({}), false],
    [
      "everything was so already",
      shared({ bookmark: "already", follow: "already" }),
      false,
    ],
    ["the follow was not asked for", shared({ follow: "off" }), false],
    ["the bookmark was not done", shared({ bookmark: "refused" }), true],
    ["the follow was not done", shared({ follow: "missing" }), true],
    [
      "the preview could not have the artist followed",
      { bookmark: "done", follow: "store", artist: null } as const,
      true,
    ],
    ["pixiv is signed out", { signedOut: true } as const, true],
    ["pixiv did not give the work", { gone: true } as const, true],
    ["the bookmark was taken back", { bookmark: "done" } as const, false],
    ["it was not bookmarked", { bookmark: "already" } as const, false],
    ["the bookmark was not taken back", { bookmark: "slow" } as const, true],
  ])("where %s", (_, end, fell) => {
    expect(fellShort(end)).toBe(fell);
  });
});

describe("what a share says", () => {
  it("names each step done, and the artist followed", () => {
    expect(sharedWords(shared({}))).toBe(
      "Copied the link, bookmarked and followed Made-up Painter.",
    );
    expect(sharedWords(shared({ follow: "off" }))).toBe(
      "Copied the link and bookmarked.",
    );
  });

  it("names the image whose link was copied, from the second on", () => {
    const image = 4;
    expect(sharedWords(shared({}), { image })).toBe(
      "Copied the link to image 4, bookmarked, and followed Made-up Painter.",
    );
    expect(sharedWords(shared({ follow: "already" }), { image })).toBe(
      "Copied the link to image 4, and bookmarked. You follow Made-up Painter already.",
    );
    expect(
      sharedWords(shared({ bookmark: "already", follow: "already" }), { image }),
    ).toBe(
      "Copied the link to image 4. It was bookmarked already. You follow Made-up Painter already.",
    );
    expect(sharedWords(shared({ follow: "off" }), { image, onPixiv: true })).toBe(
      "Copied the link to image 4, and bookmarked on pixiv.",
    );
    expect(sharedWords({ signedOut: true }, { image })).toBe(
      "Copied the link to image 4. pixiv is signed out, so nothing else was done: sign in to bookmark and follow.",
    );
    expect(sharedWords(shared({ follow: "off" }), { image: 1 })).toBe(
      "Copied the link and bookmarked.",
    );
  });

  it("says where it was done, from another tool", () => {
    expect(sharedWords(shared({}), { onPixiv: true })).toBe(
      "Copied the link, bookmarked on pixiv, and followed Made-up Painter.",
    );
    expect(sharedWords(shared({ follow: "off" }), { onPixiv: true })).toBe(
      "Copied the link and bookmarked on pixiv.",
    );
    expect(sharedWords(shared({ bookmark: "already" }), { onPixiv: true })).toBe(
      "Copied the link and followed Made-up Painter on pixiv. It was bookmarked on pixiv already.",
    );
    expect(sharedWords(shared({ follow: "already" }), { onPixiv: true })).toBe(
      "Copied the link and bookmarked on pixiv. You follow Made-up Painter on pixiv already.",
    );
  });

  it("says what was so already", () => {
    expect(sharedWords(shared({ bookmark: "already", follow: "already" }))).toBe(
      "Copied the link. It was bookmarked already. You follow Made-up Painter already.",
    );
  });

  it("says which step was not done, and why", () => {
    expect(sharedWords(shared({ bookmark: "slow", follow: "missing" }))).toBe(
      "Copied the link. Not bookmarked: pixiv did not answer in time. Made-up Painter not followed: no Follow button was found on pixiv's page.",
    );
    expect(sharedWords(shared({ bookmark: "refused", artist: null }))).toBe(
      "Copied the link and followed the artist. Not bookmarked: pixiv refused it.",
    );
    expect(sharedWords(shared({ follow: "slow", artist: null }))).toBe(
      "Copied the link and bookmarked. The artist not followed: pixiv did not answer in time.",
    );
  });

  it("says why the preview could not have the artist followed, and what to do", () => {
    expect(
      sharedWords({ bookmark: "done", follow: "store", artist: "Made-up Painter" }),
    ).toBe(
      "Copied the link and bookmarked. Made-up Painter not followed: the extension can do that only from a tab outside containers and private windows, so follow them on the artwork's page.",
    );
    expect(sharedWords({ bookmark: "already", follow: "unshown", artist: null })).toBe(
      "Copied the link. It was bookmarked already. The artist not followed: pixiv did not show the artwork's page.",
    );
  });

  it("says why nothing was done on pixiv", () => {
    expect(sharedWords({ signedOut: true })).toBe(
      "Copied the link. pixiv is signed out, so nothing else was done: sign in to bookmark and follow.",
    );
    expect(sharedWords({ signedOut: true }, { onPixiv: true })).toBe(
      "Copied the link. pixiv is signed out in Firefox's tabs outside containers, so nothing was done on pixiv: sign in to pixiv there.",
    );
    expect(sharedWords({ unread: true })).toBe(
      "Copied the link. pixiv's page could not be read, so nothing else was done.",
    );
    expect(sharedWords({ gone: true }, { onPixiv: true })).toBe(
      "Copied the link. pixiv did not give the work, so nothing was done on pixiv: it may be gone, or hidden from you.",
    );
  });
});

describe("what taking a share back says", () => {
  it("says the bookmark was taken back, or was not there", () => {
    expect(undoneWords({ bookmark: "done" })).toBe("Took back the bookmark.");
    expect(undoneWords({ bookmark: "done" }, { onPixiv: true })).toBe(
      "Took back the bookmark on pixiv.",
    );
    expect(undoneWords({ bookmark: "already" }, { onPixiv: true })).toBe(
      "It was not bookmarked on pixiv.",
    );
  });

  it("says why it was not taken back", () => {
    expect(undoneWords({ bookmark: "slow" })).toBe(
      "The bookmark was not taken back: pixiv did not answer in time.",
    );
    expect(undoneWords({ signedOut: true })).toBe(
      "pixiv is signed out, so nothing was taken back: sign in to pixiv first.",
    );
  });
});

describe("what the preview's heart says", () => {
  it("says nothing where it turned, or had turned already", () => {
    expect(heartWords({ bookmark: "done" }, true)).toBeNull();
    expect(heartWords({ bookmark: "already" }, false)).toBeNull();
  });

  it("says why it did not", () => {
    expect(heartWords({ bookmark: "refused" }, true)).toBe(
      "Not bookmarked: pixiv refused it.",
    );
    expect(heartWords({ bookmark: "slow" }, false)).toBe(
      "The bookmark was not taken back: pixiv did not answer in time.",
    );
    expect(heartWords({ signedOut: true }, true)).toBe(
      "pixiv is signed out: sign in to bookmark.",
    );
  });
});
