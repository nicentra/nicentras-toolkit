// A stand-in Shoko, as the unit tests' fake in place of `fetch` (`fakeShoko`
// of `fake-shoko.ts`) and the browser tests' server on 127.0.0.1
// (`standInShoko` of `tests/e2e/stand-ins.ts`) answer: its version, its
// series, a series' episodes and one episode, each only with its API key in
// the header `apikey`, and the page it shows a series on. It writes down what
// arrived, whatever it was. Its fields are those of Shoko 6.0.1, of which it
// has some that the tool does not read; it needs no test runner.
//
// Every series here is made up. So is how many there are.

/** An episode as Shoko has it, of which the tool reads the number, the files and the day. */
export type StandInEpisode = {
  /** AniDB's number of it. */
  anidb: number;
  number: number;
  type?: "Episode" | "Special";
  /** How many files of it are there: none is an episode that is missing. */
  files?: number;
  aired?: string;
};

export type StandInSeries = {
  /** Shoko's own number. */
  id: number;
  anidb: number;
  mal: number[];
  /** Its titles as AniDB has them: the language, the type and the title. */
  titles: [language: string, type: string, title: string][];
  /** What Shoko calls it. */
  name: string;
  aired: string;
  /** The day of its last episode, where AniDB knows one. */
  ended?: string;
  /** Its episodes that came out since Shoko last counted what is missing, by their numbers. */
  uncounted?: number[];
  /** How many episodes AniDB says it has: 0 where it does not know. */
  count: number;
  episodes: StandInEpisode[];
};

/** Episodes from `first` on, each with a file where `files` has its number. */
const episodes = (first: number, count: number, files: number[]): StandInEpisode[] =>
  Array.from({ length: count }, (_, at) => ({
    anidb: first + at,
    number: at + 1,
    files: files.includes(at + 1) ? 1 : 0,
    aired: `2018-0${at + 1}-25`,
  }));

/** Two episodes of three are there. */
export const CAT: StandInSeries = {
  id: 11,
  anidb: 90_001,
  mal: [80_001],
  titles: [
    ["x-jat", "Main", "Neko to Denchi"],
    ["ja", "Official", "猫と電池"],
    ["en", "Official", "The Cat and the Battery"],
    ["x-jat", "Short", "NtD"],
  ],
  name: "猫と電池",
  aired: "2018-01-25",
  count: 3,
  episodes: [
    ...episodes(70_001, 3, [1, 2]),
    { anidb: 70_009, number: 1, type: "Special", files: 1, aired: "2018-04-25" },
  ],
};

/** Its second season, which is all there. */
export const CAT_2: StandInSeries = {
  id: 12,
  anidb: 90_002,
  mal: [80_002],
  titles: [
    ["x-jat", "Main", "Neko to Denchi 2"],
    ["ja", "Official", "猫と電池2"],
  ],
  name: "猫と電池2",
  aired: "2020-07-31",
  count: 2,
  episodes: episodes(70_011, 2, [1, 2]),
};

/** One with a subtitle that a site may leave out. */
export const SNOW: StandInSeries = {
  id: 13,
  anidb: 90_003,
  mal: [],
  titles: [
    ["x-jat", "Main", "Yukidaruma Koujou: Kita no Machi no Monogatari"],
    ["ja", "Official", "雪だるま工場～北の町の物語～"],
    ["en", "Synonym", "Snowman Factory"],
  ],
  name: "雪だるま工場～北の町の物語～",
  aired: "2021-12-24",
  count: 2,
  episodes: episodes(70_021, 2, [1]),
};

/** One whose first episode is there, and whose second is yet to come out. */
export const FISH: StandInSeries = {
  id: 14,
  anidb: 90_004,
  mal: [80_004],
  titles: [
    ["x-jat", "Main", "Sakana Densha The Animation"],
    ["ja", "Official", "魚電車 THE ANIMATION"],
  ],
  name: "魚電車 THE ANIMATION",
  aired: "2026-11-27",
  count: 2,
  episodes: [
    { anidb: 70_031, number: 1, files: 1, aired: "2026-11-27" },
    { anidb: 70_032, number: 2, files: 0, aired: "2999-01-29" },
  ],
};

export const SERIES: readonly StandInSeries[] = [CAT, CAT_2, SNOW, FISH];

const isOut = ({ aired = "2018-01-01" }: StandInEpisode) =>
  Date.parse(aired) <= Date.now();

const about = (
  { anidb, number, type = "Episode", aired }: StandInEpisode,
  of: number,
) => ({
  ID: anidb,
  AnimeID: of,
  Type: type,
  EpisodeNumber: number,
  AirDate: aired,
  Title: `Episode ${number}`,
});

/** A series as `GET /Series` lists it. */
export function listed(series: StandInSeries) {
  const main = series.episodes.filter(({ type = "Episode" }) => type === "Episode");
  const sizes = (some: StandInEpisode[]) => ({
    Episodes: some.length,
    Specials: series.episodes.length - main.length,
  });
  return {
    IDs: {
      ID: series.id,
      ParentGroup: 1,
      AniDB: series.anidb,
      MAL: series.mal,
      Linked: { TMDB: [] },
    },
    Name: series.name,
    Sizes: {
      Local: sizes(main.filter(({ files }) => files)),
      Watched: sizes([]),
      Missing: sizes(
        main.filter(
          (one) => !one.files && isOut(one) && !series.uncounted?.includes(one.number),
        ),
      ),
      Total: sizes(main),
    },
    AniDB: {
      ID: series.anidb,
      Type: "OVA",
      Title: series.titles[0]?.[2],
      Titles: series.titles.map(([Language, Type, Name], at) => ({
        Name,
        Language,
        Type,
        Default: !at,
        Source: "AniDB",
      })),
      EpisodeCount: series.count,
      AirDate: series.aired,
      EndDate: series.ended,
    },
  };
}

export type ShokoOptions = {
  series?: readonly StandInSeries[];
  /** Its API key: a request without it is refused. */
  apiKey?: string;
};

/** A request as it arrived. */
export type ShokoArrival = { method: string; path: string; apikey: string | null };

export type ShokoStandIn = {
  arrived: ShokoArrival[];
  /** What it has: a test can change it. */
  series: readonly StandInSeries[];
  /** What it answers everything with instead, as one that is broken: 500. */
  broken: number | null;
  answer(
    method: string,
    path: string,
    header: (name: string) => string | null,
  ): { status: number; type: string; body: string };
};

/** A stand-in Shoko with `options`. */
export function standInShoko({
  series = SERIES,
  apiKey,
}: ShokoOptions = {}): ShokoStandIn {
  const arrived: ShokoArrival[] = [];
  const json = (status: number, value: unknown) => ({
    status,
    type: "application/json",
    body: JSON.stringify(value),
  });
  const standIn: ShokoStandIn = {
    arrived,
    series,
    broken: null,
    answer(method, path, header) {
      const apikey = header("apikey");
      arrived.push({ method, path, apikey });
      const { pathname, searchParams } = new URL(path, "http://shoko.example");
      if (standIn.broken) return json(standIn.broken, { title: "An error occurred." });
      const page = /^\/webui\/collection\/series\/(\d+)$/.exec(pathname);
      if (page)
        return {
          status: 200,
          type: "text/html",
          body: `<!doctype html><title>The stand-in Shoko</title><h1>Series ${page[1]}</h1>`,
        };
      if (method !== "GET") return json(405, { title: "Method Not Allowed" });
      if (pathname === "/api/v3/Init/Version")
        return json(200, {
          Server: { Version: "6.0.1", ReleaseChannel: "Stable" },
          WebUI: { Version: "2.6.1" },
        });
      if (apiKey !== undefined && apikey !== apiKey) return json(401, null);
      // What is left out of an address is left out of the answer.
      const withAniDB = <T extends { AniDB: unknown }>({ AniDB, ...rest }: T) =>
        searchParams.get("includeDataFrom") === "AniDB" ? { ...rest, AniDB } : rest;
      const list = (all: unknown[]) =>
        json(200, {
          Total: all.length,
          List: searchParams.get("pageSize") === "0" ? all : all.slice(0, 1),
        });
      if (pathname === "/api/v3/Series")
        return list(standIn.series.map((one) => withAniDB(listed(one))));
      const entry = (episode: StandInEpisode, { id, anidb }: StandInSeries) =>
        withAniDB({
          IDs: { ID: episode.anidb + 1_000, ParentSeries: id, AniDB: episode.anidb },
          Name: `Episode ${episode.number}`,
          Size: episode.files ?? 0,
          AniDB: about(episode, anidb),
        });
      const [, of] = /^\/api\/v3\/Series\/(\d+)\/Episode$/.exec(pathname) ?? [];
      if (of) {
        const one = standIn.series.find(({ id }) => id === Number(of));
        if (!one) return json(404, "No Series entry for the given seriesID");
        const missing = searchParams.get("includeMissing") === "true";
        return list(
          one.episodes
            .filter((episode) => episode.files || (missing && isOut(episode)))
            .map((episode) => entry(episode, one)),
        );
      }
      const [, number] =
        /^\/api\/v3\/Episode\/AniDB\/(\d+)\/Episode$/.exec(pathname) ?? [];
      const one = standIn.series.find(({ episodes: all }) =>
        all.some(({ anidb }) => anidb === Number(number)),
      );
      const episode = one?.episodes.find(({ anidb }) => anidb === Number(number));
      return one && episode
        ? json(200, entry(episode, one))
        : json(404, "No Episode entry for the given anidbEpisodeID");
    },
  };
  return standIn;
}
