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
  sites?: ListedSite[];
  /** What the site says of who is signed in, for a site the app checks. */
  checks?: Record<string, Checked>;
  /** An answer in place of the app's own, by `METHOD /path`. */
  answers?: Record<string, () => Response>;
};

/** Put the stand-in in place of `fetch` for the test. */
export function fakeMediaToolkit(options: FakeOptions): FakeMediaToolkit {
  const arrived: Arrival[] = [];
  vi.stubGlobal("fetch", async (input: URL | string, init: RequestInit = {}) => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    const headers = new Headers(init.headers);
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    const authorization = headers.get("Authorization");
    arrived.push({ method, path: url.pathname, authorization, body });
    if (authorization !== `Bearer ${options.token}`) return tokenRefused();
    return answer(options, method, decodeURIComponent(url.pathname), body);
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
  method: string,
  path: string,
  body: unknown,
): Response {
  const instead = options.answers?.[`${method} ${path}`];
  if (instead) return instead();

  const sites = options.sites ?? [];
  const session = path.match(/^\/api\/extension\/sessions\/([^/]+)(\/check)?$/);
  if (method === "GET" && path === "/api/extension/hello") {
    return Response.json({ app: "media-toolkit", protocol: 1 });
  }
  if (method === "GET" && path === "/api/extension/sites")
    return Response.json({ sites });
  if (method === "PUT" && session && !session[2]) {
    const site = session[1] ?? "";
    const sent = body as { cookies: unknown[]; storage: Record<string, string> };
    const wanted = sites.find((listed) => listed.site === site)?.storage ?? [];
    const got = Object.keys(sent.storage).filter((name) => wanted.includes(name));
    return Response.json({
      site,
      cookies: sent.cookies.length,
      saved: 1796378400,
      storage: got,
      missing: wanted.filter((name) => !got.includes(name)),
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
