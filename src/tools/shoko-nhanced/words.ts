// What the tool says (#129): on the toolbar's icon, in its tip and in the
// popup. Each is said in one place, from what is known of the page.
import type { Tone } from "@/ui/standing";
import type { Seen } from "./look";
import { outOf } from "./series";

/** How a series' episodes stand, as far as it is known. */
export type Count = {
  /** How many are there, and how many have come out. */
  here: number;
  out: number;
  /** Whether more of them are to come. */
  more: boolean;
  /** Which are there, by their numbers, where that was asked. */
  numbers: number[] | null;
  /** The episode that the page is of, if it is of one, and whether it is there: null where that is not known. */
  episode: { number: number; here: boolean | null } | null;
};

/** How the episodes stand of the series a page is about; null where it is about none that is there. */
export function countOf({ told, episodes }: Seen): Count | null {
  if (told.is !== "there") return null;
  const { series, episode } = told;
  const here = episodes?.here.length ?? series.here;
  const out = episodes?.out.length ?? outOf(series);
  const isHere = (number: number): boolean | null => {
    if (episodes) return episodes.here.includes(number);
    // All that came out is there, or nothing is: each is, or is not.
    return here === out || !here ? number <= here : null;
  };
  return {
    here,
    out,
    more: series.total !== null && series.total > out,
    numbers: episodes?.here ?? null,
    episode: episode === null ? null : { number: episode, here: isHere(episode) },
  };
}

/** What the toolbar's icon says of a tab, and its tip in words. */
export type Badge = { text: string; tone: "ok" | "warn"; tip: string };

/** What the icon says of a page; null where it says nothing. */
export function badgeOf(seen: Seen): Badge | null {
  if (seen.told.is === "maybe")
    return { text: "?", tone: "warn", tip: "Maybe in your Shoko" };
  const count = countOf(seen);
  if (!count) return null;
  const { here, out, episode } = count;
  if (episode ? episode.here : here === out)
    return { text: "✓", tone: "ok", tip: "In your Shoko" };
  // One that Shoko does not know to have come out, and the page is of.
  const of = Math.max(out, episode?.number ?? 0);
  return {
    text: `${here}/${of}`,
    tone: "warn",
    tip: `In your Shoko: ${here} of ${of} ${of === 1 ? "episode" : "episodes"}`,
  };
}

/** The most ranges that are said one by one: more would not fit into a line. */
const MOST_RANGES = 4;

/** Numbers in words, in ranges: "1–3, 5 and 7"; null where there are too many. */
export function rangesOf(numbers: readonly number[]): string | null {
  const ranges: [number, number][] = [];
  for (const number of numbers) {
    const last = ranges.at(-1);
    if (last?.[1] === number - 1) last[1] = number;
    else ranges.push([number, number]);
  }
  if (ranges.length > MOST_RANGES) return null;
  const said = ranges.flatMap(([from, to]) =>
    from === to
      ? [`${from}`]
      : to === from + 1
        ? [`${from}`, `${to}`]
        : [`${from}–${to}`],
  );
  const last = said.pop();
  return said.length ? `${said.join(", ")} and ${last}` : `${last}`;
}

/** Which episodes of a series are there: "You have episodes 1 and 2 of 3." */
export function episodesWords({ here, out, more, numbers }: Count): string {
  const soFar = more ? " so far" : "";
  if (!out)
    return more ? "No episode has come out yet." : "You have its specials alone.";
  if (here === out)
    return out === 1
      ? `You have its ${more ? "first" : "one"} episode${soFar}.`
      : `You have all ${out} episodes${soFar}.`;
  if (!here) return `You have none of its ${out} episodes${soFar}.`;
  const ranges = numbers && rangesOf(numbers);
  return ranges
    ? `You have ${here === 1 ? "episode" : "episodes"} ${ranges} of ${out}${soFar}.`
    : `You have ${here} of ${out} episodes${soFar}.`;
}

/** Whether the page's episode is there. */
export function episodeWords({ number, here }: NonNullable<Count["episode"]>): {
  tone: Tone;
  words: string;
} {
  if (here === null)
    return {
      tone: "quiet",
      words: `Shoko did not say whether it has episode ${number}.`,
    };
  return here
    ? { tone: "ok", words: `Episode ${number} is there.` }
    : { tone: "warn", words: `Episode ${number} is not there.` };
}

/** What a candidate is told by, beside its name: "2018, 3 episodes". */
export function candidateWords({
  year,
  episodes,
}: {
  year: number | null;
  episodes: number;
}): string {
  const count = `${episodes} ${episodes === 1 ? "episode" : "episodes"}`;
  return year === null ? count : `${year}, ${count}`;
}
