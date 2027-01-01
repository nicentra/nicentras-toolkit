// The stand-in E-Hentai, ExHentai, the site's API and its tracker, which the
// tests' proxy answers `https://e-hentai.org/`, `https://exhentai.org/`,
// `https://api.e-hentai.org/` and `https://ehtracker.org/` with
// (`startFirefox({ sites })`). The sites' pages are the unit tests'
// (`src/test/e-hentai.ts`): built after the real markup, with the site's own
// `search_presubmit`, a made-up gallery and made-up torrents. The API
// answers `tagsuggest` and `gdata` in their real shape (see
// eh-real/NOTES.md), with made-up artists whose ids are not in the order of
// its ranking, and the gallery's made-up titles. E-Hentai's torrents are the
// tracker's, and ExHentai's its own: either serves a made-up torrent only to
// a browser signed in to it.
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import {
  addressOf,
  type EHentaiHost,
  GALLERIES,
  galleryPage,
  gdataAnswers,
  LIST_VIEWS,
  searchPage,
  torrentFile,
  torrentsPage,
} from "../../src/test/e-hentai.ts";

export const EHENTAI = "e-hentai.org";
export const EXHENTAI = "exhentai.org";
export const EH_API = "api.e-hentai.org";
export const TRACKER = "ehtracker.org";

/** The cookie of a signed-in browser, the tracker's and ExHentai's, which a test puts into the browser. */
export const TRACKER_COOKIE = {
  name: "stand_in_member",
  value: "signed-in-for-the-test",
};

/** A download that was asked for: of which host, which torrent, and whether the browser was signed in. */
export type Download = { host: string; path: string; signedIn: boolean };

/** A page that was asked for: its host and path, and what it searched, if anything. */
export type Visit = { host: EHentaiHost; path: string; search: string | null };

/** What the API was asked: what it was sent, as it was sent. */
export type ApiAsk = { body: string; origin: string | null };

/**
 * The artists the API suggests for anything, in its ranking: their ids
 * are in another order, which `JSON.parse` would put them in.
 */
export const SUGGESTED = [
  { id: 2407, name: "artist ranked first" },
  { id: 108_626, name: "artist ranked second" },
  { id: 361, name: "artist ranked third" },
] as const;

export type EHentaiStandIn = {
  /** What answers each host, for the proxy. */
  sites: Record<string, RequestListener>;
  /** Every page of the two sites asked for, in the order it was. */
  visited: Visit[];
  /** Every request the API had, in the order it came. */
  asked: ApiAsk[];
  /** Every torrent that was asked for, in the order it was. */
  downloads: Download[];
};

function send(response: ServerResponse, status: number, type: string, body: string) {
  response.writeHead(status, { "Content-Type": type });
  response.end(body);
}

/** The made-up gallery of a number. */
const named = (number: string | null | undefined) =>
  GALLERIES.find(({ gid }) => String(gid) === number);

/** What answers a host of the two sites: its search, a gallery's torrents, a gallery, and ExHentai's torrents. */
function site(
  host: EHentaiHost,
  visited: Visit[],
  torrents: RequestListener,
): RequestListener {
  return (request, response) => {
    const asked = new URL(request.url ?? "/", `https://${host}`);
    if (host === EXHENTAI && asked.pathname.startsWith("/torrent/")) {
      torrents(request, response);
      return;
    }
    let html: string | null = null;
    if (asked.pathname === "/")
      html = searchPage({
        host,
        query: asked.searchParams.get("f_search") ?? "",
        // The site's own address of a view: `/?inline_set=dm_e`.
        view: LIST_VIEWS.find(
          (view) => asked.searchParams.get("inline_set") === `dm_${view}`,
        ),
      });
    else if (asked.pathname === "/gallerytorrents.php")
      html = torrentsPage({
        host,
        gallery: named(asked.searchParams.get("gid")),
      });
    else if (asked.pathname.startsWith("/g/"))
      html = galleryPage({ host, gallery: named(asked.pathname.split("/")[2]) });
    // Only its pages are written down: not the icon Firefox asks for.
    if (!html) {
      send(response, 404, "text/plain", "Not Found");
      return;
    }
    visited.push({
      host,
      path: asked.pathname,
      search: asked.searchParams.get("f_search"),
    });
    send(response, 200, "text/html; charset=UTF-8", html);
  };
}

/** The body of a request, as text. */
async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * What answers the API: `POST /api.php` with a JSON body, as the real one
 * answers, and without CORS headers, as it has none: the extension reaches
 * it by its host permission alone.
 */
function api(asked: ApiAsk[]): RequestListener {
  return (request, response) => {
    if (request.method !== "POST" || request.url !== "/api.php") {
      send(response, 404, "text/plain", "Not Found");
      return;
    }
    bodyOf(request).then(
      (body) => {
        asked.push({ body, origin: request.headers.origin ?? null });
        let method: unknown;
        try {
          ({ method } = JSON.parse(body) as { method?: unknown });
        } catch {
          method = null;
        }
        if (method === "gdata") {
          const { gidlist } = JSON.parse(body) as { gidlist?: [number, string][] };
          send(response, 200, "application/json", gdataAnswers(gidlist ?? []));
          return;
        }
        if (method !== "tagsuggest") {
          send(response, 200, "application/json", '{"error":"Invalid API call."}');
          return;
        }
        const tags = SUGGESTED.map(
          ({ id, name }) => `"${id}":{"ns":"artist","tn":${JSON.stringify(name)}}`,
        ).join(",");
        send(response, 200, "application/json", `{"tags":{${tags}}}`);
      },
      () => send(response, 400, "text/plain", "Bad Request"),
    );
  };
}

/**
 * What serves the torrents of a site, as `host`: a torrent of a made-up
 * gallery, at the address the link of a signed-in account goes to, to a
 * browser that sends its cookie of the sign-in; to any other, a page that is
 * no torrent, as a site answers one that is not signed in.
 */
function torrentsOf(
  of: EHentaiHost,
  host: string,
  downloads: Download[],
): RequestListener {
  return (request, response) => {
    const path = new URL(request.url ?? "/", `https://${host}`).pathname;
    const torrent = GALLERIES.flatMap(({ torrents }) => torrents).find(
      (one) => addressOf(one, of) === `https://${host}${path}`,
    );
    if (!torrent) {
      send(response, 404, "text/plain", "Not Found");
      return;
    }
    const signedIn = (request.headers.cookie ?? "")
      .split(/;\s*/)
      .includes(`${TRACKER_COOKIE.name}=${TRACKER_COOKIE.value}`);
    downloads.push({ host, path, signedIn });
    if (!signedIn) {
      send(response, 200, "text/html", "<html><body>Please log in.</body></html>");
      return;
    }
    response.writeHead(200, { "Content-Type": "application/x-bittorrent" });
    response.end(Buffer.from(torrentFile(torrent.name)));
  };
}

export function standInEHentai(): EHentaiStandIn {
  const visited: Visit[] = [];
  const asked: ApiAsk[] = [];
  const downloads: Download[] = [];
  const tracker = torrentsOf(EHENTAI, TRACKER, downloads);
  return {
    sites: {
      [EHENTAI]: site(EHENTAI, visited, tracker),
      [EXHENTAI]: site(EXHENTAI, visited, torrentsOf(EXHENTAI, EXHENTAI, downloads)),
      [EH_API]: api(asked),
      [TRACKER]: tracker,
    },
    visited,
    asked,
    downloads,
  };
}
