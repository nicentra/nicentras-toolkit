// A series of the owner's Shoko, as much of it as is kept (#129): what tells
// it by a page, and how much of it is there. Nothing else of Shoko's answer.

/** A series of the owner's Shoko. */
export type Series = {
  /** Shoko's own number of it, which its page has in its address. */
  id: number;
  /** AniDB's number. What the owner answered is kept by it, as it is the same in every Shoko. */
  anidb: number;
  /** MyAnimeList's numbers: none, one or several. */
  mal: number[];
  /** What Shoko calls it, by the owner's settings there. */
  name: string;
  /** Its titles in romanised Japanese, the main one first. */
  romaji: string[];
  english: string[];
  japanese: string[];
  /** The year it began in. */
  year: number | null;
  /** How many of its episodes are there. */
  here: number;
  /** How many have come out and are not there. */
  missing: number;
  /** How many it has in all, those to come among them; null where AniDB does not know. */
  total: number | null;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** An entry of an answer, as what it has or as nothing. */
export const recordOf = (value: unknown): Record<string, unknown> =>
  isRecord(value) ? value : {};

/** A number of something that has one: whole, and 1 or more. */
export const numberOf = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;

const countOf = (value: unknown): number => numberOf(value) ?? 0;

/** The year of Shoko's date ("2022-09-30"). */
const yearOf = (date: unknown): number | null =>
  numberOf(Number(typeof date === "string" ? /^(\d{4})-/.exec(date)?.[1] : undefined));

/**
 * How many episodes have come out and are not there. Shoko counts that now and
 * then alone: one that came out since is in none of its counts but the whole.
 * So of a series that has ended, every episode counts.
 */
function missingOf(sizes: Record<string, unknown>, ended: unknown): number {
  const counted = (size: unknown) => countOf(recordOf(size).Episodes);
  const hasEnded = typeof ended === "string" && Date.parse(ended) <= Date.now();
  const missing = counted(sizes.Missing);
  return hasEnded
    ? Math.max(missing, counted(sizes.Total) - counted(sizes.Local))
    : missing;
}

/** The titles of one language, the main one first, each once. */
function titlesIn(titles: unknown, language: string): string[] {
  const named = (Array.isArray(titles) ? titles : [])
    .map(recordOf)
    // "Short" is a made-up abbreviation, which several series can share.
    .filter(({ Language, Type }) => Language === language && Type !== "Short");
  const main = named.filter(({ Type }) => Type === "Main");
  const names = [...main, ...named].map(({ Name }) => Name);
  return [...new Set(names.filter((name) => typeof name === "string" && !!name))].map(
    String,
  );
}

/** A series as Shoko's answer lists it; null where it is none. */
export function readSeries(given: unknown): Series | null {
  const { IDs, Name, AniDB, Sizes } = recordOf(given);
  const ids = recordOf(IDs);
  const about = recordOf(AniDB);
  const sizes = recordOf(Sizes);
  const id = numberOf(ids.ID);
  const anidb = numberOf(ids.AniDB);
  if (!id || !anidb) return null;
  const counted = (size: unknown) => countOf(recordOf(size).Episodes);
  const known = numberOf(about.EpisodeCount);
  return {
    id,
    anidb,
    mal: (Array.isArray(ids.MAL) ? ids.MAL : []).filter((mal) => !!numberOf(mal)),
    name: typeof Name === "string" && Name ? Name : `AniDB ${anidb}`,
    romaji: titlesIn(about.Titles, "x-jat"),
    english: titlesIn(about.Titles, "en"),
    japanese: titlesIn(about.Titles, "ja"),
    year: yearOf(about.AirDate),
    here: counted(sizes.Local),
    missing: missingOf(sizes, about.EndDate),
    total: known && Math.max(known, counted(sizes.Total)),
  };
}

/** How many of a series' episodes have come out, as Shoko counts them. */
export const outOf = ({ here, missing }: Series): number => here + missing;
