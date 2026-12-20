// The stand-in E-Hentai, ExHentai and the site's API, which the tests' proxy
// answers `https://e-hentai.org/`, `https://exhentai.org/` and
// `https://api.e-hentai.org/` with (`startFirefox({ sites })`). The sites'
// pages are the unit tests' (`src/test/e-hentai.ts`): built after the real
// markup, with the site's own `search_presubmit`, a made-up gallery and
// made-up torrents. The API answers `tagsuggest` in its real shape (see
// eh-real/NOTES.md), with made-up artists whose ids are not in the order of
// its ranking.
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import {
  type EHentaiHost,
  galleryPage,
  searchPage,
  torrentsPage,
} from "../../src/test/e-hentai";

export const EHENTAI = "e-hentai.org";
export const EXHENTAI = "exhentai.org";
export const EH_API = "api.e-hentai.org";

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
};

function send(response: ServerResponse, status: number, type: string, body: string) {
  response.writeHead(status, { "Content-Type": type });
  response.end(body);
}

/** What answers a host of the two sites: its search, a gallery's torrents, a gallery. */
function site(host: EHentaiHost, visited: Visit[]): RequestListener {
  return (request, response) => {
    const asked = new URL(request.url ?? "/", `https://${host}`);
    let html: string | null = null;
    if (asked.pathname === "/")
      html = searchPage({ host, query: asked.searchParams.get("f_search") ?? "" });
    else if (asked.pathname === "/gallerytorrents.php") html = torrentsPage({ host });
    else if (asked.pathname.startsWith("/g/")) html = galleryPage({ host });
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

export function standInEHentai(): EHentaiStandIn {
  const visited: Visit[] = [];
  const asked: ApiAsk[] = [];
  return {
    sites: {
      [EHENTAI]: site(EHENTAI, visited),
      [EXHENTAI]: site(EXHENTAI, visited),
      [EH_API]: api(asked),
    },
    visited,
    asked,
  };
}
