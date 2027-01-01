import { describe, expect, it } from "vitest";
import type { Shared } from "./page/steps";
import { fellShort, sharedWords, stepWords, undoneWords, undoStepWords } from "./words";

const shared = (values: Partial<Extract<Shared, { signedOut: false }>>): Shared => ({
  signedOut: false,
  like: "done",
  repost: "done",
  follow: "done",
  name: "made_up_artist",
  ...values,
});

describe("what a share says", () => {
  it("names each step done, and the poster followed", () => {
    expect(sharedWords(shared({}))).toBe(
      "Copied the link, liked, retweeted and followed @made_up_artist.",
    );
    expect(sharedWords(shared({ follow: "off" }))).toBe(
      "Copied the link, liked and retweeted.",
    );
  });

  it("says where it was done, from another tool", () => {
    expect(sharedWords(shared({}), { onX: true })).toBe(
      "Copied the link, liked and retweeted on Twitter, and followed @made_up_artist.",
    );
    expect(sharedWords(shared({ follow: "off" }), { onX: true })).toBe(
      "Copied the link, liked and retweeted on Twitter.",
    );
    expect(
      sharedWords(shared({ like: "already", repost: "done" }), { onX: true }),
    ).toBe(
      "Copied the link, retweeted on Twitter, and followed @made_up_artist. It was liked already.",
    );
  });

  it("says what was so already", () => {
    expect(
      sharedWords(shared({ like: "already", repost: "already", follow: "already" })),
    ).toBe(
      "Copied the link. It was liked and retweeted already. You follow @made_up_artist already.",
    );
  });

  it("says which step was not done, and why", () => {
    expect(sharedWords(shared({ like: "slow", follow: "missing" }))).toBe(
      "Copied the link and retweeted. Not liked: Twitter did not answer in time. @made_up_artist not followed: no such control of Twitter's was found.",
    );
  });

  it("says that Twitter is signed out", () => {
    expect(sharedWords({ signedOut: true })).toBe(
      "Copied the link. Twitter is signed out, so nothing else was done: sign in to like, retweet and follow.",
    );
  });
});

describe("what taking a share back says", () => {
  it("names what was taken back, and what was not there", () => {
    expect(undoneWords({ signedOut: false, like: "done", repost: "done" })).toBe(
      "Took back the like and the retweet.",
    );
    expect(
      undoneWords({ signedOut: false, like: "already", repost: "done" }, { onX: true }),
    ).toBe("Took back the retweet on Twitter. It was not liked.");
    expect(undoneWords({ signedOut: false, like: "already", repost: "already" })).toBe(
      "It was neither liked nor retweeted.",
    );
  });

  it("says which was not taken back, and why", () => {
    expect(undoneWords({ signedOut: false, like: "done", repost: "slow" })).toBe(
      "Took back the like. The retweet was not taken back: Twitter did not answer in time.",
    );
  });
});

describe("a share that fell short", () => {
  it("is one with a step not done, or with Twitter signed out", () => {
    expect(fellShort(shared({ repost: "slow" }))).toBe(true);
    expect(fellShort(shared({ follow: "missing" }))).toBe(true);
    expect(fellShort({ signedOut: true })).toBe(true);
    expect(fellShort({ signedOut: false, like: "done", repost: "slow" })).toBe(true);
  });

  it("is none where all was done, was so already, or was not asked for", () => {
    expect(fellShort(shared({}))).toBe(false);
    expect(
      fellShort(shared({ like: "already", repost: "already", follow: "already" })),
    ).toBe(false);
    expect(fellShort(shared({ follow: "off" }))).toBe(false);
    expect(fellShort({ signedOut: false, like: "already", repost: "done" })).toBe(
      false,
    );
  });
});

describe("a step under way", () => {
  it("is said as it is, with the poster who is followed", () => {
    expect(
      (["like", "repost", "follow"] as const).map((step) => stepWords(step, "someone")),
    ).toEqual(["Liking…", "Retweeting…", "Following @someone…"]);
    expect((["like", "repost"] as const).map(undoStepWords)).toEqual([
      "Taking back the like…",
      "Taking back the retweet…",
    ]);
  });
});
