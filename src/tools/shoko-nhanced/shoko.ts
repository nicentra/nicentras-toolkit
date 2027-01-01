// The owner's Shoko asked, in the background script alone (#129). Every
// address of it that is ever asked is one of `ASKS`, with GET: some of
// Shoko's that are asked so start a job or delete something (`/Action/…`),
// and its settings have a password in the clear. The API key goes into the
// header `apikey` and nowhere else, and neither it nor the address into a
// word that is said of an asking.
import { below, getJson, NOT_THERE } from "@/server/ask";
import { Failure } from "@/server/failure";
import { numberOf, readSeries, recordOf, type Series } from "./series";
import type { Shoko } from "./settings";

const API = "/api/v3";

/** What Shoko is asked for, and nothing else of it is. */
export const ASKS = {
  /** Its version. It is told without a key, too. */
  version: () => `${API}/Init/Version`,
  /** Every series, in one answer. */
  series: () => `${API}/Series?pageSize=0&includeDataFrom=AniDB`,
  /** A series' episodes, those that are missing among them. By Shoko's number. */
  episodes: (series: number) =>
    `${API}/Series/${series}/Episode?pageSize=0&includeMissing=true&includeDataFrom=AniDB`,
  /** An episode, by AniDB's number of it. */
  episode: (anidb: number) =>
    `${API}/Episode/AniDB/${anidb}/Episode?includeDataFrom=AniDB`,
};

/** Where a series is shown in Shoko's own pages, by Shoko's number. */
export const seriesAddress = ({ url }: Shoko, series: number): string =>
  below(url, `/webui/collection/series/${series}`);

const NOT_SHOKO = "What answers at this address is not Shoko.";

/** What Shoko answers of `path`, one of `ASKS`; a `Failure` says what stood in the way. */
async function ask(
  { url, apiKey }: Shoko,
  path: string,
  { orNotThere = false } = {},
): Promise<unknown> {
  return getJson({
    name: "Shoko",
    url,
    path,
    headers: apiKey ? { apikey: apiKey } : {},
    refused: apiKey
      ? "Shoko refused the API key."
      : "Shoko asks for an API key, which is made in its settings, under API Keys.",
    orNotThere,
  });
}

/** What a list of Shoko's holds. */
function listIn(answer: unknown): unknown[] {
  const { List } = recordOf(answer);
  if (!Array.isArray(List)) throw new Failure(NOT_SHOKO);
  return List;
}

/** Which version Shoko is: "6.0.1". */
export async function askVersion(shoko: Shoko): Promise<string> {
  const { Version } = recordOf(recordOf(await ask(shoko, ASKS.version())).Server);
  if (typeof Version !== "string") throw new Failure(NOT_SHOKO);
  return Version;
}

/** Every series of Shoko's. */
export const askSeries = async (shoko: Shoko): Promise<Series[]> =>
  listIn(await ask(shoko, ASKS.series())).flatMap((given) => readSeries(given) ?? []);

/** Which of a series' episodes are there, and which have come out, by their numbers. */
export type Episodes = { here: number[]; out: number[] };

/** Whether a day is yet to come: Shoko writes "2027-01-31". */
const isToCome = (day: unknown): boolean =>
  typeof day === "string" && Date.parse(day) > Date.now();

/**
 * The episodes of a series, by Shoko's number of it. Its specials, trailers
 * and credits do not count, nor does one that is yet to come out.
 */
export async function askEpisodes(shoko: Shoko, series: number): Promise<Episodes> {
  const episodes = listIn(await ask(shoko, ASKS.episodes(series))).flatMap((given) => {
    const { AniDB, Size } = recordOf(given);
    const { Type, EpisodeNumber, AirDate } = recordOf(AniDB);
    const number = Type === "Episode" ? numberOf(EpisodeNumber) : null;
    const here = numberOf(Size) !== null;
    return number && (here || !isToCome(AirDate)) ? [{ number, here }] : [];
  });
  const inOrder = (some: typeof episodes) =>
    [...new Set(some.map(({ number }) => number))].toSorted((a, b) => a - b);
  return { here: inOrder(episodes.filter(({ here }) => here)), out: inOrder(episodes) };
}

/**
 * Which series an episode is of, by AniDB's number of the episode, and its
 * number there, null for a special; null where Shoko does not have its series.
 */
export async function askEpisode(
  shoko: Shoko,
  anidb: number,
): Promise<{ anidb: number; episode: number | null } | null> {
  const answer = await ask(shoko, ASKS.episode(anidb), { orNotThere: true });
  if (answer === NOT_THERE) return null;
  const { AnimeID, Type, EpisodeNumber } = recordOf(recordOf(answer).AniDB);
  const series = numberOf(AnimeID);
  if (!series) throw new Failure(NOT_SHOKO);
  return {
    anidb: series,
    episode: Type === "Episode" ? numberOf(EpisodeNumber) : null,
  };
}
