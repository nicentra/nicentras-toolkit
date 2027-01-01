// What is kept of the owner's Shoko (#129): its series, as far as a page is
// told by them (`series.ts`), when they were asked, and how the last asking
// went; and until Firefox is closed, the episodes of the series that were
// looked at. The background script writes it (`look.ts`), the options page
// counts it, and a site's page hears nothing of it.
import { storage } from "#imports";
import { isMoment } from "@/kept/record";
import { keptOrNot } from "@/kept/values";
import { readAsked } from "@/server/asked";
import { LISTED } from "./anilist";
import { numberOf, recordOf, type Series } from "./series";
import { getShoko, setShoko, type Shoko } from "./settings";
import type { Episodes } from "./shoko";

/** The library, as Shoko last listed it. */
export type Library = {
  /** When it was asked, in ms since the epoch. */
  at: number;
  series: Series[];
};

const count = (value: unknown): number => numberOf(value) ?? 0;

const texts = (value: unknown): string[] =>
  (Array.isArray(value) ? value : []).filter((one) => typeof one === "string");

const numbers = (value: unknown): number[] =>
  (Array.isArray(value) ? value : []).filter((one) => numberOf(one) !== null);

/** A series as it is kept, by its rule. */
function readKept(value: unknown): Series | null {
  const kept = recordOf(value);
  const id = numberOf(kept.id);
  const anidb = numberOf(kept.anidb);
  if (!id || !anidb || typeof kept.name !== "string") return null;
  return {
    id,
    anidb,
    name: kept.name,
    mal: numbers(kept.mal),
    romaji: texts(kept.romaji),
    english: texts(kept.english),
    japanese: texts(kept.japanese),
    year: numberOf(kept.year),
    here: count(kept.here),
    missing: count(kept.missing),
    total: numberOf(kept.total),
  };
}

/** The library as it is kept, by its rule: null where there is none. */
export function readLibrary(value: unknown): Library | null {
  const { at, series } = recordOf(value);
  if (!isMoment(at) || !Array.isArray(series)) return null;
  return { at, series: series.flatMap((one) => readKept(one) ?? []) };
}

/** The library, and how the last asking of it went. */
export const LIBRARY = keptOrNot("local:shokoNhanced.library", readLibrary);
export const ASKED = keptOrNot("local:shokoNhanced.libraryAsked", readAsked);

/**
 * When Shoko last did not answer for what is asked beside its series: kept
 * until Firefox is closed, as the background script stops when idle.
 */
export const NO_ANSWER_AT = keptOrNot("session:shokoNhanced.noAnswerAt", (value) =>
  isMoment(value) ? value : null,
);

/** What was asked of one thing, and when. */
export type Dated<T> = T & { at: number };

/** How many things' answers are kept until Firefox is closed: past it, the oldest go. */
const MOST = 200;

/** Answers by the number of what was asked, kept until Firefox is closed. */
function untilClosed<T>(key: `session:${string}`, read: (value: unknown) => T | null) {
  const item = storage.defineItem<Record<string, Dated<T>>>(key, { fallback: {} });
  let writing: Promise<void> = Promise.resolve();
  return {
    async get(id: number): Promise<Dated<T> | null> {
      const kept = recordOf(await item.getValue())[id];
      const { at } = recordOf(kept);
      const value = read(kept);
      return value && isMoment(at) ? { ...value, at } : null;
    },
    set(id: number, value: T): Promise<void> {
      writing = writing
        .catch(() => undefined)
        .then(async () => {
          const all: [string, Dated<T>][] = Object.entries(
            await item.getValue(),
          ).filter(([kept]) => kept !== String(id));
          all.push([String(id), { ...value, at: Date.now() }]);
          const newest = all.toSorted(([, one], [, other]) => other.at - one.at);
          await item.setValue(Object.fromEntries(newest.slice(0, MOST)));
        });
      return writing;
    },
    forget: () => item.removeValue(),
  };
}

/** The episodes of a series, by Shoko's number of it. */
export const EPISODES = untilClosed<Episodes>(
  "session:shokoNhanced.episodes",
  (value) => {
    const { here, out } = recordOf(value);
    return Array.isArray(here) && Array.isArray(out)
      ? { here: numbers(here), out: numbers(out) }
      : null;
  },
);

/** Which series an episode is of, by AniDB's number of the episode: null where Shoko has it not. */
export const EPISODE = untilClosed<{
  of: { anidb: number; episode: number | null } | null;
}>("session:shokoNhanced.episode", (value) => {
  const kept = recordOf(value);
  if (!("of" in kept)) return null;
  const { anidb, episode } = recordOf(kept.of);
  const series = numberOf(anidb);
  return { of: series ? { anidb: series, episode: numberOf(episode) } : null };
});

/** Forget the library, and everything that was asked for it. The owner's answers stay. */
export async function forgetLibrary(): Promise<void> {
  await Promise.all([
    LIBRARY.forget(),
    ASKED.forget(),
    EPISODES.forget(),
    EPISODE.forget(),
    NO_ANSWER_AT.forget(),
    LISTED.forget(),
  ]);
}

/**
 * Keep `changes` of Shoko's settings. At another address is another library,
 * and at none there is none: what was known is forgotten, once the address is
 * kept, as what is being asked looks at it before it stays. With another key,
 * only how the last asking went is.
 */
export async function keepShoko(changes: Partial<Shoko>): Promise<void> {
  const before = await getShoko();
  await setShoko(changes);
  if (changes.url !== undefined && changes.url !== before.url) await forgetLibrary();
  else if (changes.apiKey !== undefined && changes.apiKey !== before.apiKey)
    await Promise.all([ASKED.forget(), NO_ANSWER_AT.forget()]);
}
