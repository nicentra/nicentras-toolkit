import { describe, expect, it } from "vitest";
import type { Shared } from "./page/steps";
import { sharedWords, undoneWords } from "./words";

const shared = (values: Partial<Extract<Shared, { bookmark: unknown }>>): Shared => ({
  bookmark: "done",
  follow: "done",
  artist: "Made-up Painter",
  ...values,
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
