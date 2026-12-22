import { describe, expect, it } from "vitest";
import type { Shared } from "./page/steps";
import { sharedWords, undoneWords } from "./words";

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
      "Copied the link, liked, reposted and followed @made_up_artist.",
    );
    expect(sharedWords(shared({ follow: "off" }))).toBe(
      "Copied the link, liked and reposted.",
    );
  });

  it("says where it was done, from another tool", () => {
    expect(sharedWords(shared({}), { onX: true })).toBe(
      "Copied the link, liked and reposted on X, and followed @made_up_artist.",
    );
    expect(sharedWords(shared({ follow: "off" }), { onX: true })).toBe(
      "Copied the link, liked and reposted on X.",
    );
    expect(
      sharedWords(shared({ like: "already", repost: "done" }), { onX: true }),
    ).toBe(
      "Copied the link, reposted on X, and followed @made_up_artist. It was liked already.",
    );
  });

  it("says what was so already", () => {
    expect(
      sharedWords(shared({ like: "already", repost: "already", follow: "already" })),
    ).toBe(
      "Copied the link. It was liked and reposted already. You follow @made_up_artist already.",
    );
  });

  it("says which step was not done, and why", () => {
    expect(sharedWords(shared({ like: "slow", follow: "missing" }))).toBe(
      "Copied the link and reposted. Not liked: X did not answer in time. @made_up_artist not followed: no such control of X's was found.",
    );
  });

  it("says that X is signed out", () => {
    expect(sharedWords({ signedOut: true })).toBe(
      "Copied the link. X is signed out, so nothing else was done: sign in to like, repost and follow.",
    );
  });
});

describe("what taking a share back says", () => {
  it("names what was taken back, and what was not there", () => {
    expect(undoneWords({ signedOut: false, like: "done", repost: "done" })).toBe(
      "Took back the like and the repost.",
    );
    expect(
      undoneWords({ signedOut: false, like: "already", repost: "done" }, { onX: true }),
    ).toBe("Took back the repost on X. It was not liked.");
    expect(undoneWords({ signedOut: false, like: "already", repost: "already" })).toBe(
      "It was neither liked nor reposted.",
    );
  });

  it("says which was not taken back, and why", () => {
    expect(undoneWords({ signedOut: false, like: "done", repost: "slow" })).toBe(
      "Took back the like. The repost was not taken back: X did not answer in time.",
    );
  });
});
