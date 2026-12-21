// A stand-in for Media Toolkit's routes for the extension (media-toolkit#387),
// in place of `fetch`: it answers as the contract says and writes down what
// arrived.
import { vi } from "vitest";
import type { Checked, ListedSite } from "../tools/media-toolkit/app";

export type Arrival = {
  method: string;
  path: string;
  authorization: string | null;
  body: unknown;
};

export type FakeMediaToolkit = {
  /** Every request, in the order it came. */
  arrived: Arrival[];
  /** The bodies of the sessions that were put, by site. */
  sessions(): Map<string, unknown>;
};

export type FakeOptions = {
  token: string;
  /**
   * The sites it lists. One whose `missing` is null is listed without the
   * field, as an app older than it lists it.
   */
  sites?: ListedSite[];
  /** What the site says of who is signed in, for a site the app checks. */
  checks?: Record<string, Checked>;
  /** An answer in place of the app's own, by `METHOD /path`. */
  answers?: Record<string, () => Response>;
};

/**
 * Put the stand-in in place of `fetch` for the test. A site it lists is
 * listed as saved once a session of it was put, at the moment it was put,
 * with what that session came without (`missing`), as the app lists it and
 * the browser tests' stand-in does.
 */
export function fakeMediaToolkit(options: FakeOptions): FakeMediaToolkit {
  const arrived: Arrival[] = [];
  const sites = (options.sites ?? []).map((site) => ({ ...site }));
  vi.stubGlobal("fetch", async (input: URL | string, init: RequestInit = {}) => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    const headers = new Headers(init.headers);
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    const authorization = headers.get("Authorization");
    arrived.push({ method, path: url.pathname, authorization, body });
    if (authorization !== `Bearer ${options.token}`) return tokenRefused();
    return answer(options, sites, method, decodeURIComponent(url.pathname), body);
  });
  return {
    arrived,
    sessions: () =>
      new Map(
        arrived
          .filter((arrival) => arrival.method === "PUT")
          .map((arrival) => [arrival.path.split("/").at(-1) ?? "", arrival.body]),
      ),
  };
}

function answer(
  options: FakeOptions,
  sites: ListedSite[],
  method: string,
  path: string,
  body: unknown,
): Response {
  const instead = options.answers?.[`${method} ${path}`];
  if (instead) return instead();

  const session = path.match(/^\/api\/extension\/sessions\/([^/]+)(\/check)?$/);
  if (method === "GET" && path === "/api/extension/hello") {
    return Response.json({ app: "media-toolkit", protocol: 1 });
  }
  if (method === "GET" && path === "/api/extension/sites") {
    return Response.json({
      sites: sites.map(({ missing, ...site }) =>
        missing === null ? site : { ...site, missing },
      ),
    });
  }
  if (method === "PUT" && session && !session[2]) {
    const site = session[1] ?? "";
    const sent = body as { cookies: unknown[]; storage: Record<string, string> };
    const listed = sites.find((listed) => listed.site === site);
    const wanted = listed?.storage ?? [];
    const got = Object.keys(sent.storage).filter((name) => wanted.includes(name));
    const saved = Date.now() / 1000;
    const missing = wanted.filter((name) => !got.includes(name));
    if (listed) {
      listed.saved = saved;
      if (listed.missing !== null) listed.missing = missing;
    }
    return Response.json({
      site,
      cookies: sent.cookies.length,
      saved,
      storage: got,
      missing,
    });
  }
  if (method === "POST" && session?.[2]) {
    const checked = options.checks?.[session[1] ?? ""];
    return checked
      ? Response.json(checked)
      : Response.json({ detail: "The app cannot check this site." }, { status: 409 });
  }
  return Response.json({ detail: "Not Found" }, { status: 404 });
}

/** The answer the app gives a request without its token. */
export function tokenRefused(): Response {
  return Response.json(
    { detail: "That is not the token of this app." },
    { status: 401 },
  );
}
