import { describe, expect, it } from "vitest";
import type { Seen } from "./look";
import type { Series } from "./series";
import { badgeOf, countOf, episodesWords, episodeWords, rangesOf } from "./words";

const SERIES: Series = {
  id: 11,
  anidb: 90_001,
  mal: [],
  name: "Neko to Denchi",
  romaji: ["Neko to Denchi"],
  english: [],
  japanese: [],
  year: 2018,
  here: 2,
  missing: 1,
  total: 3,
};

/** What is known of a page of the series, `here` of the episodes that came `out`. */
const there = (
  { here = 2, missing = 1, total = 3 as number | null } = {},
  episode: number | null = null,
  episodes: Seen["episodes"] = null,
): Seen => ({
  told: { is: "there", series: { ...SERIES, here, missing, total }, episode, said: [] },
  episodes,
  asOf: 1,
});

describe("the toolbar's icon", () => {
  const says = (seen: Seen) => {
    const badge = badgeOf(seen);
    return badge && `${badge.text} ${badge.tone}: ${badge.tip}`;
  };
  const ALL = { here: 3, missing: 0 };

  it("has a tick where all that came out is there", () => {
    expect(says(there(ALL))).toBe("✓ ok: In your Shoko");
    // Twelve more are yet to come.
    expect(says(there({ ...ALL, total: 15 }))).toBe("✓ ok: In your Shoko");
    expect(says(there(ALL, 3))).toBe("✓ ok: In your Shoko");
  });

  it("counts where not all of it is there", () => {
    expect(says(there())).toBe("2/3 warn: In your Shoko: 2 of 3 episodes");
    expect(says(there({ here: 0, missing: 1, total: 1 }))).toBe(
      "0/1 warn: In your Shoko: 0 of 1 episode",
    );
  });

  it("says how many are there alone where Firefox would cut the rest off", () => {
    expect(says(there({ here: 7, missing: 5, total: 12 }))).toBe(
      "7 warn: In your Shoko: 7 of 12 episodes",
    );
    expect(says(there({ here: 7, missing: 2, total: 12 }))).toBe(
      "7/9 warn: In your Shoko: 7 of 9 episodes",
    );
  });

  it("goes by the episode on an episode's page", () => {
    const asked = { here: [1, 2], out: [1, 2, 3] };
    expect(says(there({}, 2, asked))).toBe("✓ ok: In your Shoko");
    expect(says(there({}, 3, asked))).toBe("2/3 warn: In your Shoko: 2 of 3 episodes");
    // Which are there was not asked yet.
    expect(says(there({}, 2))).toBe("2/3 warn: In your Shoko: 2 of 3 episodes");
    // One that Shoko does not know to have come out, and that the site has.
    expect(says(there({ ...ALL, total: 4 }, 4))).toBe(
      "3/4 warn: In your Shoko: 3 of 4 episodes",
    );
  });

  it("asks where it may be there, and says nothing else", () => {
    const seen = (told: Seen["told"]): Seen => ({ told, episodes: null, asOf: 1 });
    expect(says(seen({ is: "maybe", candidates: [] }))).toBe(
      "? warn: Maybe in your Shoko",
    );
    expect(says(seen({ is: "not", regular: false, said: [] }))).toBeNull();
    expect(says(seen({ is: "nothing" }))).toBeNull();
    expect(says(seen({ is: "unknown", why: "asking", regular: false }))).toBeNull();
  });
});

describe("the episodes in words", () => {
  const words = (...of: Parameters<typeof there>) => {
    const count = countOf(there(...of));
    return count && episodesWords(count);
  };

  it("says which are there, where that was asked", () => {
    expect(words({}, null, { here: [1, 2], out: [1, 2, 3] })).toBe(
      "You have episodes 1 and 2 of 3.",
    );
    expect(words({}, null, { here: [3], out: [1, 2, 3] })).toBe(
      "You have episode 3 of 3.",
    );
    expect(words()).toBe("You have 2 of 3 episodes.");
  });

  it("says that all are, or none, and that more are to come", () => {
    expect(words({ here: 3, missing: 0 })).toBe("You have all 3 episodes.");
    expect(words({ here: 1, missing: 0, total: 1 })).toBe("You have its one episode.");
    expect(words({ here: 1, missing: 0, total: 2 })).toBe(
      "You have its first episode so far.",
    );
    expect(words({ here: 3, missing: 0, total: 12 })).toBe(
      "You have all 3 episodes so far.",
    );
    expect(words({ here: 0, missing: 3 })).toBe("You have none of its 3 episodes.");
    expect(words({ here: 0, missing: 0, total: 3 })).toBe(
      "No episode has come out yet.",
    );
    expect(words({ here: 0, missing: 0, total: null })).toBe(
      "You have its specials alone.",
    );
  });

  it("has many in ranges, and counts them where there are too many of those", () => {
    expect(rangesOf([1, 2, 3, 5, 7, 8])).toBe("1–3, 5, 7 and 8");
    expect(rangesOf([4])).toBe("4");

    const out = Array.from({ length: 24 }, (_, at) => at + 1);
    const some = (total: number, ...missing: number[]) => {
      const here = out.filter((number) => !missing.includes(number));
      const numbers = { here: here.length, missing: missing.length, total };
      return words(numbers, null, { here, out });
    };
    expect(some(24, 10, 11, 12)).toBe("You have episodes 1–9 and 13–24 of 24.");
    expect(some(26, 10, 11, 12)).toBe("You have 1–9 and 13–24 of 24 so far.");
    // In one line of the popup, whichever they are.
    expect(some(24, 2, 5, 8, 11, 14, 17, 20)).toBe("You have 17 of 24 episodes.");
  });

  it("says whether the page's episode is there, or that it is not known", () => {
    const said = (...of: Parameters<typeof there>) => {
      const episode = countOf(there(...of))?.episode;
      return episode && episodeWords(episode).words;
    };
    const asked = { here: [1, 2], out: [1, 2, 3] };
    expect(said({}, 2, asked)).toBe("Episode 2 is there.");
    expect(said({}, 3, asked)).toBe("Episode 3 is not there.");
    expect(said({}, 2)).toBe("Shoko did not say whether it has episode 2.");
    expect(said({ here: 3, missing: 0 }, 2)).toBe("Episode 2 is there.");
    expect(said({ here: 0, missing: 3 }, 2)).toBe("Episode 2 is not there.");
    expect(said({})).toBeNull();
  });
});
