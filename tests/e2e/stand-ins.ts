// Stand-ins on this machine for what the extension talks to: Media Toolkit's
// routes for the extension (media-toolkit#387, protocol 1), a site that a
// browser signs in to, Transmission's RPC, qBittorrent, LANraragi and Shoko. No test
// reaches the real app, a real site or a real one of these servers.
import {
  createServer,
  type IncomingMessage,
  type RequestListener,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import {
  type LanraragiOptions,
  type LanraragiStandIn,
  standInLanraragi as lanraragiAnswering,
} from "../../src/test/lanraragi.ts";
import {
  type QbittorrentOptions,
  type QbittorrentStandIn,
  standInQbittorrent as qbittorrentAnswering,
} from "../../src/test/qbittorrent.ts";
import {
  type ShokoOptions,
  type ShokoStandIn,
  standInShoko as shokoAnswering,
} from "../../src/test/shoko.ts";
import {
  type TransmissionOptions,
  type TransmissionStandIn,
  standInTransmission as transmissionAnswering,
} from "../../src/test/transmission.ts";

export type Arrival = {
  method: string;
  path: string;
  authorization: string | undefined;
  body: unknown;
};

export type StandIn = {
  /** Where it answers, such as `http://127.0.0.1:50123`. */
  url: string;
  close: () => Promise<void>;
};

/**
 * What became of a request, and when, in ms since 1970: it came, it was
 * answered, or the browser closed its connection before it was answered.
 */
export type Happening = {
  at: number;
  what: "came" | "answered" | "dropped";
  method: string;
  path: string;
};

export type AppStandIn = StandIn & {
  /** Every request, in the order it came. */
  arrived: Arrival[];
  /** Every request's coming and going, in order. */
  happened: Happening[];
  /** Who the check says is signed in, on every site, from now on. */
  signedInAs: string;
  /** How long a check takes to be answered, in ms, from now on. */
  checkAfter: number;
  /** What answers a request, for the proxy to have it at an https:// address as well. */
  answer: RequestListener;
};

/**
 * How the app answers for one site where it does not keep its session and
 * say that it is signed in as `signedInAs`, as the real app does for a site
 * it refuses, or whose check says otherwise.
 */
export type SiteAnswers = {
  /** What a session of the site is answered with, in place of being kept. */
  put?: { status: number; detail: string };
  /**
   * What a check of the site answers: what the site says of who is signed
   * in, or a status and the app's `detail` in place of an answer.
   */
  check?:
    | { signedIn: boolean | null; as: string | null; detail: string | null }
    | { status: number; detail: string };
};

export type ListedSite = {
  site: string;
  wanted: boolean;
  saved: number | null;
  storage: string[];
  /** What the session kept came without; none where it is not given. */
  missing?: string[];
  checks: boolean;
};

/** Media Toolkit as the extension sees it, on 127.0.0.1. */
export async function standInApp({
  token,
  sites: given,
  signedInAs,
  checkAfter = 0,
  answers = {},
}: {
  token: string;
  sites: ListedSite[];
  /** Who the check says is signed in, on every site, until it is changed. */
  signedInAs: string;
  /** How long a check takes to be answered, in ms, as a slow site makes it. */
  checkAfter?: number;
  /** How the app answers for a site otherwise, by site. */
  answers?: Record<string, SiteAnswers>;
}): Promise<AppStandIn> {
  const arrived: Arrival[] = [];
  const happened: Happening[] = [];
  const checks = { signedInAs, checkAfter };
  // A copy, which a session that is put marks as saved, with what it lacks.
  const sites = given.map((site) => ({ ...site, missing: site.missing ?? [] }));
  const answer: RequestListener = async (request, response) => {
    const body = await read(request);
    const path = new URL(request.url ?? "/", "http://stand-in").pathname;
    const method = request.method ?? "GET";
    arrived.push({ method, path, authorization: request.headers.authorization, body });
    happened.push({ at: Date.now(), what: "came", method, path });
    response.on("close", () =>
      happened.push({
        at: Date.now(),
        what: response.writableFinished ? "answered" : "dropped",
        method,
        path,
      }),
    );

    if (request.headers.authorization !== `Bearer ${token}`) {
      return json(response, 401, { detail: "That is not the token of this app." });
    }
    const session = path.match(/^\/api\/extension\/sessions\/([^/]+)(\/check)?$/);
    if (method === "GET" && path === "/api/extension/hello") {
      return json(response, 200, { app: "media-toolkit", protocol: 1 });
    }
    if (method === "GET" && path === "/api/extension/sites") {
      return json(response, 200, { sites });
    }
    const site = decodeURIComponent(session?.[1] ?? "");
    const otherwise = Object.hasOwn(answers, site) ? answers[site] : undefined;
    if (method === "PUT" && session && !session[2]) {
      if (otherwise?.put) {
        const { status, detail } = otherwise.put;
        return json(response, status, { detail });
      }
      const sent = body as { cookies: unknown[]; storage: Record<string, string> };
      const listed = sites.find((listed) => listed.site === site);
      const wanted = listed?.storage ?? [];
      const got = Object.keys(sent.storage).filter((name) => wanted.includes(name));
      const saved = Date.now() / 1000;
      const missing = wanted.filter((name) => !got.includes(name));
      // The app lists when it last got a session of the site from now on,
      // and what that session came without.
      if (listed) {
        listed.saved = saved;
        listed.missing = missing;
      }
      return json(response, 200, {
        site,
        cookies: sent.cookies.length,
        saved,
        storage: got,
        missing,
      });
    }
    if (method === "POST" && session?.[2]) {
      await new Promise((resolve) => setTimeout(resolve, checks.checkAfter));
      if (response.destroyed) return;
      const check = otherwise?.check;
      if (check && "status" in check) {
        return json(response, check.status, { detail: check.detail });
      }
      if (check) return json(response, 200, check);
      return json(response, 200, {
        signedIn: true,
        as: checks.signedInAs,
        detail: null,
      });
    }
    return json(response, 404, { detail: "Not Found" });
  };
  return {
    ...(await listen(createServer(answer), "127.0.0.1")),
    answer,
    arrived,
    happened,
    get signedInAs() {
      return checks.signedInAs;
    },
    set signedInAs(who: string) {
      checks.signedInAs = who;
    },
    get checkAfter() {
      return checks.checkAfter;
    },
    set checkAfter(after: number) {
      checks.checkAfter = after;
    },
  };
}

/**
 * A site at `localhost` that signs the browser in: its page sets a cookie and
 * a value in its local storage. `?as=<mark>` adds the mark to both, as
 * another account's session would differ (`marked`).
 */
export async function standInSite({
  cookie,
  storage,
}: {
  cookie: { name: string; value: string };
  storage: { name: string; value: string };
}): Promise<StandIn> {
  return listenOnLoopback((request, response) => {
    const asked = new URL(request.url ?? "/", "http://stand-in");
    // Only its page signs in: the icon Firefox asks for sets no cookie.
    if (asked.pathname !== "/") {
      response.writeHead(404);
      response.end();
      return;
    }
    const mark = asked.searchParams.get("as");
    const value = mark ? marked(cookie.value, mark) : cookie.value;
    const kept = mark ? marked(storage.value, mark) : storage.value;
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Set-Cookie": `${cookie.name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax`,
    });
    response.end(`<!doctype html>
<title>The site of the test</title>
<script>localStorage.setItem(${JSON.stringify(storage.name)}, ${JSON.stringify(kept)});</script>
<p>Signed in.</p>`);
  });
}

export type TransmissionServer = StandIn &
  Pick<TransmissionStandIn, "arrived" | "added" | "renamed"> & {
    /** Its RPC's address, as the options page is given it. */
    rpc: string;
    /** What answers a request, for the proxy to have it at another address as well. */
    answer: RequestListener;
  };

/**
 * Transmission's RPC on 127.0.0.1, at `/transmission/rpc`, as the unit tests'
 * stand-in answers it (`src/test/transmission.ts`): the session id's 409,
 * Basic authentication, and the protocol of the version it is started with.
 */
export async function standInTransmission(
  options: TransmissionOptions = {},
): Promise<TransmissionServer> {
  const transmission = transmissionAnswering(options);
  const answer = async (request: IncomingMessage, response: ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    if (request.method !== "POST" || request.url !== "/transmission/rpc") {
      response.writeHead(404);
      response.end();
      return;
    }
    const answered = await transmission.answer({
      header: (name) => {
        const value = request.headers[name.toLowerCase()];
        return typeof value === "string" ? value : null;
      },
      body: Buffer.concat(chunks).toString("utf8"),
    });
    if (response.destroyed) return;
    response.writeHead(answered.status, answered.headers);
    response.end(answered.body);
  };
  const standIn = await listen(createServer(answer), "127.0.0.1");
  return {
    ...standIn,
    answer: (request, response) => void answer(request, response),
    rpc: `${standIn.url}/transmission/rpc`,
    arrived: transmission.arrived,
    added: transmission.added,
    renamed: transmission.renamed,
  };
}

export type QbittorrentServer = StandIn &
  Pick<QbittorrentStandIn, "arrived" | "added" | "renamed"> & {
    /** What answers a request, for the proxy to have it at another address as well. */
    answer: RequestListener;
  };

/** qBittorrent on 127.0.0.1, as the unit tests' stand-in answers it (`src/test/qbittorrent.ts`). */
export async function standInQbittorrent(
  options: QbittorrentOptions = {},
): Promise<QbittorrentServer> {
  const qbittorrent = qbittorrentAnswering(options);
  const answer = async (request: IncomingMessage, response: ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const { pathname, searchParams } = new URL(
      request.url ?? "/",
      "http://qbittorrent",
    );
    const header = (name: string) => {
      const value = request.headers[name.toLowerCase()];
      return typeof value === "string" ? value : null;
    };
    const type = header("Content-Type");
    const answered = await qbittorrent.answer({
      method: request.method ?? "GET",
      path: pathname.replace("/api/v2/", ""),
      query: searchParams,
      header,
      form: type
        ? await new Response(Buffer.concat(chunks), {
            headers: { "Content-Type": type },
          }).formData()
        : null,
    });
    if (response.destroyed) return;
    response.writeHead(answered.status, { "Content-Type": answered.type });
    response.end(answered.body);
  };
  return {
    ...(await listen(createServer(answer), "127.0.0.1")),
    answer: (request, response) => void answer(request, response),
    arrived: qbittorrent.arrived,
    added: qbittorrent.added,
    renamed: qbittorrent.renamed,
  };
}

export type LanraragiServer = StandIn & LanraragiStandIn;

/** LANraragi on 127.0.0.1, as the unit tests' stand-in answers it (`src/test/lanraragi.ts`). */
export async function standInLanraragi(
  options: LanraragiOptions = {},
): Promise<LanraragiServer> {
  const lanraragi = lanraragiAnswering(options);
  const server = createServer((request, response) => {
    const { status, type, body } = lanraragi.answer(request.url ?? "/", (name) => {
      const value = request.headers[name.toLowerCase()];
      return typeof value === "string" ? value : null;
    });
    response.writeHead(status, { "Content-Type": type });
    response.end(body);
  });
  return Object.assign(lanraragi, await listen(server, "127.0.0.1"));
}

export type ShokoServer = StandIn &
  ShokoStandIn & {
    /** How long an answer takes, in ms, from now on. */
    answerAfter: number;
  };

/** Shoko on 127.0.0.1, as the unit tests' stand-in answers it (`src/test/shoko.ts`). */
export async function standInShoko(options: ShokoOptions = {}): Promise<ShokoServer> {
  const shoko = Object.assign(shokoAnswering(options), { answerAfter: 0 });
  const server = createServer(async (request, response) => {
    const { method = "GET", url = "/", headers } = request;
    const { status, type, body } = shoko.answer(method, url, (name) => {
      const value = headers[name.toLowerCase()];
      return typeof value === "string" ? value : null;
    });
    if (shoko.answerAfter) await new Promise((go) => setTimeout(go, shoko.answerAfter));
    if (response.destroyed) return;
    response.writeHead(status, { "Content-Type": type });
    response.end(body);
  });
  return Object.assign(shoko, await listen(server, "127.0.0.1"));
}

/** A value of the stand-in site as `?as=<mark>` sets it. */
export function marked(value: string, mark: string): string {
  return `${value} (${mark})`;
}

async function listen(
  server: ReturnType<typeof createServer>,
  host: string,
  port = 0,
): Promise<StandIn> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen({ port, host }, () => {
      server.off("error", reject);
      resolve();
    });
  });
  const { port: taken } = server.address() as AddressInfo;
  const shown = host.includes(":") ? `[${host}]` : host;
  return {
    url: `http://${shown}:${taken}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/**
 * A stand-in at `localhost`: on both loopback addresses, at one port,
 * whichever of them Firefox takes `localhost` for, and on no other address.
 * Listening beyond this machine (`::`) has Windows' firewall ask about Node,
 * once for each checkout, as each has its own `node.exe`.
 */
async function listenOnLoopback(answer: RequestListener): Promise<StandIn> {
  for (let tries = 1; ; tries++) {
    const four = await listen(createServer(answer), "127.0.0.1");
    const port = Number(new URL(four.url).port);
    try {
      const six = await listen(createServer(answer), "::1", port);
      return {
        url: `http://localhost:${port}`,
        close: async () => {
          await Promise.all([four.close(), six.close()]);
        },
      };
    } catch (error) {
      await four.close();
      // The port is free on the one address and taken on the other: another.
      if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE" || tries === 5)
        throw error;
    }
  }
}

async function read(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : undefined;
}

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}
