// What is known of a page, in the background script (#129): told at once from
// what is kept, and told again once what is due was asked. The toolbar's icon
// (`marks.ts`) and the popup (`messages.ts`) both go by it.
//
// Shoko is asked for its series as a page about a series is opened and the
// last answer is older than a quarter of an hour, and by a click; not for
// five minutes where it did not answer. Beside them, it is asked for the
// episodes of a series where the page needs them, and for which series an
// episode of AniDB's is of.
import { mayReach } from "@/server/address";
import { FRESH, HOLD, isDue, isPast } from "@/server/asked";
import { Failure, wordsOf } from "@/server/failure";
import { askAniList, listedAs } from "./anilist";
import { ANSWERS } from "./answers";
import {
  ASKED,
  EPISODE,
  EPISODES,
  LIBRARY,
  type Library,
  NO_ANSWER_AT,
} from "./library";
import { outOf, type Series } from "./series";
import { getShoko, type Shoko } from "./settings";
import { askEpisode, askEpisodes, askSeries, askVersion, type Episodes } from "./shoko";
import { type Page, subjectOf } from "./sites";
import { type Known, tell, type Told } from "./tell";

/** What is known of a page now. */
export type Seen = {
  told: Told;
  /** Which episodes of the series it is about are there, where that was asked. */
  episodes: Episodes | null;
  /** When Shoko's series were asked: null where nothing is kept of it. */
  asOf: number | null;
};

/** What is known of `page`, from what is kept alone. */
export async function look(page: Page): Promise<Seen> {
  const [library, known] = await Promise.all([LIBRARY.get(), knownOf(page)]);
  const told = tell(library?.series ?? [], page, known);
  return {
    told,
    episodes:
      library && told.is === "there" ? await episodesOf(told.series, library) : null,
    asOf: library?.at ?? null,
  };
}

/** What is kept beside the library that tells `page`. */
async function knownOf(page: Page): Promise<Known> {
  const subject = subjectOf(page)?.subject;
  const answers = await ANSWERS.get();
  if (subject?.by === "anilist")
    return { answers, anilist: await listedAs(subject.id) };
  if (subject?.by === "episode")
    return { answers, episode: (await EPISODE.get(subject.id))?.of };
  return { answers };
}

/**
 * The episodes of `series` that were asked for, unless Shoko listed it since
 * with others.
 */
async function episodesOf(series: Series, { at }: Library): Promise<Episodes | null> {
  const kept = await EPISODES.get(series.id);
  if (!kept) return null;
  const same = kept.here.length === series.here && kept.out.length === outOf(series);
  return same || kept.at >= at ? { here: kept.here, out: kept.out } : null;
}

/** Shoko as it can be asked; null without an address, or without Firefox's leave for it. */
async function reachable(): Promise<Shoko | null> {
  const shoko = await getShoko();
  return shoko.url && (await mayReach(shoko.url)) ? shoko : null;
}

/** How much is asked for a page. */
export type Asking = {
  /** Ask whatever was asked before, too: the owner said so. */
  now?: boolean;
  /** Ask which episodes are there, also where the page is none of them: the popup says it. */
  episodes?: boolean;
};

/**
 * Ask what is due for `page`, and have `heard` called after each answer that
 * can have changed what is known of it; whether Shoko was asked for its
 * series. What stood in the way of that is kept (`ASKED`); of anything else,
 * nothing more is known than before.
 */
export async function askAbout(
  page: Page,
  { now = false, episodes = false }: Asking,
  heard: () => Promise<void> = async () => undefined,
): Promise<boolean> {
  const subject = subjectOf(page)?.subject;
  const shoko = await reachable();
  if (!subject || !shoko) return false;
  const [library, asked] = await Promise.all([LIBRARY.get(), ASKED.get()]);
  const due = now || isDue(library, asked);
  await Promise.all([
    due && askLibrary().then(heard),
    subject.by === "anilist" && askAniList(subject.id, { again: now }).then(heard),
    subject.by === "episode" && askOfEpisode(shoko, subject.id, now).then(heard),
  ]);
  // It did not answer just now: it is not asked for more.
  if (due && (await ASKED.get())?.failed) return due;
  const { told, episodes: known } = await look(page);
  // A series that is all there has every episode there, whichever the page is.
  const needed =
    told.is === "there" &&
    (episodes || (told.episode !== null && told.series.missing > 0));
  if (needed) {
    await askEpisodesOf(shoko, told.series, { now, outdated: !known });
    await heard();
  }
  return due;
}

/** What is being asked of a Shoko for a page, by its address and what it is. */
const underWay = new Map<string, Promise<void>>();

/**
 * Ask Shoko for `what` of a page, unless it did not answer a while ago. The
 * popup and the icon may want the same at once: it is asked once.
 */
function askOf(what: string, now: boolean, ask: () => Promise<void>): Promise<void> {
  const mine =
    underWay.get(what) ??
    unlessHeld(now, ask).finally(() => {
      underWay.delete(what);
    });
  underWay.set(what, mine);
  return mine;
}

async function unlessHeld(now: boolean, ask: () => Promise<void>): Promise<void> {
  const [at, asked] = await Promise.all([NO_ANSWER_AT.get(), ASKED.get()]);
  const last = Math.max(at ?? 0, asked?.failed ? asked.at : 0);
  if (!now && !isPast(last, HOLD)) return;
  try {
    await ask();
    if (at) await NO_ANSWER_AT.forget();
  } catch {
    // What is not known of it is said as not known.
    await NO_ANSWER_AT.set(Date.now());
  }
}

/** Ask of which series an episode of AniDB's is. */
async function askOfEpisode(shoko: Shoko, id: number, now: boolean): Promise<void> {
  const kept = await EPISODE.get(id);
  if (kept && !now && !isPast(kept.at, FRESH)) return;
  await askOf(`${shoko.url} episode ${id}`, now, async () => {
    const of = await askEpisode(shoko, id);
    if (await isAt(shoko.url)) await EPISODE.set(id, { of });
  });
}

/** Ask which episodes of a series are there, unless the answer there is holds: `outdated` says it does not. */
async function askEpisodesOf(
  shoko: Shoko,
  { id }: Series,
  { now, outdated }: { now: boolean; outdated: boolean },
): Promise<void> {
  const kept = outdated ? null : await EPISODES.get(id);
  if (kept && !now && !isPast(kept.at, FRESH)) return;
  await askOf(`${shoko.url} episodes ${id}`, now, async () => {
    const episodes = await askEpisodes(shoko, id);
    if (await isAt(shoko.url)) await EPISODES.set(id, episodes);
  });
}

/** Whether Shoko is still the one at `url`. */
const isAt = async (url: string): Promise<boolean> => (await getShoko()).url === url;

/** The asking of Shoko's series that is under way, and the settings it goes by. */
let asking: { by: string; answer: Promise<Library> } | null = null;

/**
 * Ask Shoko for its series now, and keep what it says: the library, or what
 * stood in the way, in words. One that is under way with the same settings is
 * waited for instead.
 */
export async function askLibrary(): Promise<Library | string> {
  const shoko = await getShoko();
  const by = JSON.stringify(shoko);
  while (asking && asking.by !== by) await asking.answer.catch(() => undefined);
  const mine = (asking ??= { by, answer: readSeriesOf(shoko) });
  try {
    return await mine.answer;
  } catch (error) {
    return wordsOf(error);
  } finally {
    if (asking === mine) asking = null;
  }
}

async function readSeriesOf(shoko: Shoko): Promise<Library> {
  if (!shoko.url) throw new Failure("Give Shoko's address first.");
  if (!(await mayReach(shoko.url)))
    throw new Failure("The extension may not reach that address yet: allow it first.");
  try {
    const series = await askSeries(shoko);
    const library = { at: Date.now(), series };
    const changed = new Failure("The address was changed meanwhile.");
    if (!(await isAt(shoko.url))) throw changed;
    await LIBRARY.set(library);
    // The options page changes the address first and forgets the library then,
    // so one of the two comes last.
    if (!(await isAt(shoko.url))) {
      await LIBRARY.forget();
      throw changed;
    }
    await Promise.all([
      ASKED.set({ at: library.at, failed: null }),
      NO_ANSWER_AT.forget(),
    ]);
    return library;
  } catch (error) {
    await ASKED.set({ at: Date.now(), failed: wordsOf(error) });
    throw error;
  } finally {
    if (!(await isAt(shoko.url))) await ASKED.forget();
  }
}

/**
 * "Test connection" and "Ask again now" of the options page: Shoko's version
 * and how many series it has, or what stood in the way.
 */
export async function askLibraryNow(): Promise<{ connected: boolean; words: string }> {
  const library = await askLibrary();
  if (typeof library === "string") return { connected: false, words: library };
  const count = library.series.length;
  const has = `it has ${count.toLocaleString("en")} series.`;
  const version = await askVersion(await getShoko()).catch(() => null);
  return {
    connected: true,
    words: version
      ? `Connected to Shoko ${version}: ${has}`
      : `Connected to Shoko: ${has}`,
  };
}
