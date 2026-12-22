import { describe, expect, it } from "vitest";
import { agoWords, badgeWords } from "./source-badge";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("how long ago a post was seen", () => {
  it.each([
    [0, "just now"],
    [59_999, "just now"],
    // A moment a little ahead of this browser's clock, from another tab's.
    [-5_000, "just now"],
    [MINUTE, "1 minute ago"],
    [59 * MINUTE, "59 minutes ago"],
    [HOUR, "1 hour ago"],
    [2 * HOUR + 59 * MINUTE, "2 hours ago"],
    [DAY, "1 day ago"],
    [29 * DAY, "29 days ago"],
    [30 * DAY, "1 month ago"],
    [364 * DAY, "12 months ago"],
    [365 * DAY, "1 year ago"],
    [800 * DAY, "2 years ago"],
  ])("is said of %i ms as %s", (ms, words) => {
    expect(agoWords(ms)).toBe(words);
  });
});

describe("what the badge says", () => {
  const POST = { kind: "x", user: null, id: "1870000000000000001" } as const;

  it("names Twitter alone while what was seen is read", () => {
    expect(badgeWords(POST, {}, 0)).toBe("On Twitter");
  });

  it("says what was seen, never what was not done", () => {
    expect(badgeWords(POST, { seen: null }, 0)).toBe(
      "On Twitter: not seen liked or retweeted in this browser",
    );
    expect(
      badgeWords(
        POST,
        { seen: { liked: false, retweeted: true, at: 1_000 } },
        1_000 + 3 * DAY,
      ),
    ).toBe("On Twitter: seen retweeted, 3 days ago");
  });

  it("says whether pixiv says the work is bookmarked, and names pixiv alone while it does not", () => {
    const WORK = { kind: "pixiv", id: 9001 } as const;
    expect(badgeWords(WORK, { bookmarked: true }, 0)).toBe("On pixiv: bookmarked");
    expect(badgeWords(WORK, { bookmarked: false }, 0)).toBe("On pixiv: not bookmarked");
    expect(badgeWords(WORK, {}, 0)).toBe("On pixiv");
    expect(badgeWords(WORK, { bookmarked: null }, 0)).toBe("On pixiv");
  });

  it("says nothing for a source elsewhere", () => {
    expect(
      badgeWords({ kind: "other" }, { seen: null, bookmarked: true }, 0),
    ).toBeNull();
  });
});
