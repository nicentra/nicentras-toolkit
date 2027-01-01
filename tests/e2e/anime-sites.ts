// The stand-ins of Shoko nHanced's five sites and of AniList's API, which the
// tests' proxy answers their addresses with (`startFirefox({ sites })`). The
// pages are the unit tests' (`src/test/anime-sites.ts`), about the made-up
// series of the stand-in Shoko (`src/test/shoko.ts`) and about some that it
// does not have. AniList's goes from page to page without a load, as its app
// does; AniDB's are an address and nothing that was ever seen.
import type { RequestListener } from "node:http";
import {
  anidbPage,
  anilistAnswer,
  anilistPage,
  hanimePage,
  hstreamPage,
  malPage,
} from "../../src/test/anime-sites.ts";
import type { Sites } from "./proxy.ts";

/** The pages that the tests open, by what each is about. */
export const PAGES = {
  anidb: "https://anidb.net/anime/90001",
  /** An episode of it, which its series is not named on. */
  anidbEpisode: "https://anidb.net/episode/70003",
  /** A page whose app goes on to a regular anime, and to none. */
  anilist: "https://anilist.co/anime/700001/Neko-to-Denchi/",
  mal: "https://myanimelist.net/anime/80002/Neko_to_Denchi_2",
  /** A regular anime, which Shoko does not have. */
  malRegular: "https://myanimelist.net/anime/80999/A_Regular_One",
  hanime: "https://hanime.tv/videos/hentai/neko-to-denchi-1",
  /** An episode that is not there, of a series that is. */
  hstream: "https://hstream.moe/hentai/neko-to-denchi-3",
  /** One whose title is only close to the one Shoko has. */
  close: "https://hstream.moe/hentai/yukidaruma-koujou-1",
  closeNext: "https://hstream.moe/hentai/yukidaruma-koujou-2",
  closeElsewhere: "https://hanime.tv/videos/hentai/yukidaruma-koujou-2",
  /** One that Shoko does not have. */
  other: "https://hstream.moe/hentai/hoshi-no-mise-1",
} as const;

/** The series of hstream.moe and hanime.tv, by the name in their addresses. */
const SERIES: Readonly<Record<string, readonly [title: string, japanese: string]>> = {
  "neko-to-denchi": ["Neko to Denchi", "猫と電池"],
  "neko-to-denchi-s3": ["Neko to Denchi 3", "猫と電池3"],
  "yukidaruma-koujou": ["Yukidaruma Koujou", "雪だるま工場"],
  "hoshi-no-mise": ["Hoshi no Mise", "星の店"],
};

/** What a page's address on either of them names. */
function episodeAt(path: string) {
  const [, name = "", episode = ""] = /([^/]+)-(\d+)$/.exec(path) ?? [];
  const [title, japanese] = SERIES[name] ?? [name, ""];
  return { name, title, japanese, episode };
}

export type AnimeSites = {
  /** What answers each host, for the proxy. */
  sites: Sites;
  /** Every page asked for, by its address. */
  visited: string[];
  /** What AniList's API was asked, each with the cookies it came with. */
  asked: { body: string; cookie: string | undefined }[];
};

export function standInAnimeSites(): AnimeSites {
  const visited: string[] = [];
  const asked: AnimeSites["asked"] = [];
  const pages =
    (host: string, page: (path: string) => string): RequestListener =>
    (request, response) => {
      const { pathname } = new URL(request.url ?? "/", `https://${host}`);
      if (pathname === "/favicon.ico") {
        response.writeHead(404).end();
        return;
      }
      visited.push(`https://${host}${pathname}`);
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(page(pathname));
    };
  const api: RequestListener = async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks).toString("utf8");
    asked.push({ body, cookie: request.headers.cookie });
    const answer = anilistAnswer(body);
    response.writeHead(answer.status, { "Content-Type": "application/json" });
    response.end(answer.body);
  };
  return {
    sites: {
      "anidb.net": pages("anidb.net", anidbPage),
      "anilist.co": pages("anilist.co", anilistPage),
      "graphql.anilist.co": api,
      "myanimelist.net": pages("myanimelist.net", (path) =>
        malPage(path.includes("/80999/") ? "PG-13 - Teens 13 or older" : "Rx - Hentai"),
      ),
      "hanime.tv": pages("hanime.tv", (path) => {
        const { title, japanese, episode } = episodeAt(path);
        return hanimePage(`${title} ${episode}`, [`${japanese} ${episode}`]);
      }),
      "hstream.moe": pages("hstream.moe", (path) => {
        const { name, title, japanese, episode } = episodeAt(path);
        return hstreamPage(name, `${title} - ${episode}`, japanese);
      }),
    },
    visited,
    asked,
  };
}
