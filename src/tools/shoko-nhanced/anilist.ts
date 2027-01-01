// What AniList says of a series' number (#129): its number on MyAnimeList,
// which Shoko knows, and whether it is for adults. Its public API is asked
// from the background script, without cookies or an account, once of each
// number, and what it says is kept. It takes 30 requests a minute, and is
// left alone for one where it refuses.
import { storage } from "#imports";
import { defineRecord, isMoment } from "@/kept/record";
import { isPast } from "@/server/asked";
import { numberOf, recordOf } from "./series";

export const ANILIST_API = "https://graphql.anilist.co";

/** What the tool needs Firefox's leave for, for the API to answer it. */
export const ANILIST_ORIGINS = [`${ANILIST_API}/*`];

/** How long AniList is left alone once it did not answer, in ms. */
export const LEFT_ALONE = 60_000;

const REQUEST_TIME = 15_000;

/** What AniList says of a number. */
export type Listed = {
  /** The series' number on MyAnimeList, where AniList knows one. */
  mal: number | null;
  adult: boolean;
};

/** What AniList said, by its numbers. */
export const LISTED = defineRecord<Listed & { at: number }>(
  "shokoNhanced.anilist",
  (value) => {
    const { mal, adult, at } = recordOf(value);
    return isMoment(at) && typeof adult === "boolean"
      ? { mal: numberOf(mal), adult, at }
      : null;
  },
);

/** When AniList last did not answer: kept until Firefox is closed, as this script stops when idle. */
const NO_ANSWER_AT = storage.defineItem<number>("session:shokoNhanced.noAniListAt");

/** What is known of a number, from what is kept. */
export const listedAs = async (id: number): Promise<Listed | undefined> =>
  (await LISTED.get([String(id)])).get(String(id));

/** The askings under way, so that two tabs of one series ask once. */
const asking = new Map<number, Promise<void>>();

/**
 * Ask AniList for the number `id`, and keep what it says. Nothing is asked
 * where it is known, but for a number on MyAnimeList that it did not have,
 * where the owner asks `again`.
 */
export async function askAniList(id: number, { again = false } = {}): Promise<void> {
  const known = await listedAs(id);
  if (known && (known.mal !== null || !again)) return;
  const at = await NO_ANSWER_AT.getValue();
  if (isMoment(at) && !isPast(at, LEFT_ALONE)) return;
  const mine = asking.get(id) ?? askFor(id);
  asking.set(id, mine);
  try {
    await mine;
  } finally {
    asking.delete(id);
  }
}

const QUERY = "query($id:Int){Media(id:$id){id idMal isAdult}}";

async function askFor(id: number): Promise<void> {
  let media: Record<string, unknown>;
  try {
    const response = await fetch(ANILIST_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { id } }),
      credentials: "omit",
      signal: AbortSignal.timeout(REQUEST_TIME),
    });
    // It has no such series, which is no refusal: nothing is kept of it.
    if (response.status === 404) return;
    if (!response.ok) throw new Error(`AniList answered ${response.status}.`);
    media = recordOf(recordOf(recordOf(await response.json()).data).Media);
  } catch {
    await NO_ANSWER_AT.setValue(Date.now());
    return;
  }
  if (numberOf(media.id) !== id) return;
  const listed = { mal: numberOf(media.idMal), adult: media.isAdult === true };
  await LISTED.set(new Map([[String(id), { ...listed, at: Date.now() }]]));
  await LISTED.trim();
}
