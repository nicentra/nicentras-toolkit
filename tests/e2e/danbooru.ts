// The stand-in Danbooru, which the tests' proxy answers
// `https://danbooru.donmai.us/` with (`startFirefox({ sites })`), and its CDN,
// `https://cdn.donmai.us/`. Its pages are the unit tests' (`src/test/danbooru.ts`):
// built after the real markup, with what the tool reads and made-up tags,
// signed in as a made-up account. Its API is theirs too (`danbooru-api.ts`).
//
// It keeps a session as Rails does: a page sets a session cookie and carries
// the session's token in its CSRF meta, and a write (anything but GET) is
// taken only with that cookie, that token as `X-CSRF-Token`, and no `Origin`
// but the site's own. Otherwise it answers 422, as Rails does for a token it
// cannot verify, and 403 where nobody is signed in. It writes down what each
// request of the API carried (`requests`), so that a test sees that the page
// asked as the site's own page does.
import { randomBytes } from "node:crypto";
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import { By, until, type WebDriver } from "selenium-webdriver";
import {
  type Answer,
  type DanbooruApi,
  danbooruApi,
} from "../../src/test/danbooru-api.ts";
import {
  DANBOORU_USER,
  type DanbooruTheme,
  type DanbooruUser,
  POSTS,
  postPage,
  postsPage,
} from "../../src/test/danbooru.ts";
import { png, wav } from "./media.ts";

export const DANBOORU = "danbooru.donmai.us";
export const CDN = "cdn.donmai.us";

const ORIGIN = `https://${DANBOORU}`;
/** Danbooru's session cookie. */
const SESSION = "_danbooru2_session";

/** A page that was asked for: its path, and the tags it searched, if any. */
export type Visit = { path: string; tags: string | null; page: string | null };

/** A request of the API, and what it carried that Rails looks at. */
export type Carried = {
  method: string;
  /** Its path and query. */
  url: string;
  /** Its session cookie: one of the stand-in's, one it does not know, or none. */
  session: "right" | "unknown" | "none";
  /** Its `X-CSRF-Token`: the session's token, another, or none. */
  token: "right" | "wrong" | "none";
  /** Its `Origin`, where it sent one. */
  origin: string | null;
  /** Its `Sec-Fetch-Site`, which says whose request Firefox took it for. */
  site: string | null;
  /** What the stand-in answered. */
  status: number;
};

export type DanbooruStandIn = {
  /** What answers a request for the site, for the proxy. */
  answer: RequestListener;
  /** Every page asked for, in the order it was. */
  visited: Visit[];
  /** Every request of the API, in the order it came. */
  requests: Carried[];
  /** The theme its pages are in, which a test may change. */
  theme: DanbooruTheme;
  /** The account's posts, favourites and votes, as the API changed them. */
  api: DanbooruApi;
  /** What a request carried, judged by the sessions the stand-in gave. */
  carried(request: IncomingMessage): Omit<Carried, "status" | "url" | "method">;
};

const cookiesOf = (request: IncomingMessage) =>
  new Map(
    (request.headers.cookie ?? "")
      .split(";")
      .map((pair) => pair.trim().split("="))
      .filter((pair): pair is [string, string] => pair.length === 2)
      .map(([name, value]) => [name, value]),
  );

const json = (response: ServerResponse, { status, body }: Answer) => {
  if (body === undefined) {
    response.writeHead(status);
    response.end();
    return;
  }
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
};

export function standInDanbooru({
  user = DANBOORU_USER,
}: { user?: DanbooruUser } = {}): DanbooruStandIn {
  const visited: Visit[] = [];
  const requests: Carried[] = [];
  const api = danbooruApi({ user });
  // Each session the stand-in gave, by its cookie, and its token.
  const sessions = new Map<string, string>();

  const carried: DanbooruStandIn["carried"] = (request) => {
    const cookie = cookiesOf(request).get(SESSION);
    const known = cookie === undefined ? undefined : sessions.get(cookie);
    const header = request.headers["x-csrf-token"];
    const token = typeof header === "string" ? header : undefined;
    const origin = request.headers.origin ?? null;
    const site = request.headers["sec-fetch-site"];
    return {
      session:
        cookie === undefined ? "none" : known === undefined ? "unknown" : "right",
      token: token === undefined ? "none" : token === known ? "right" : "wrong",
      origin,
      site: typeof site === "string" ? site : null,
    };
  };

  /** The session of a page's request: the one its cookie names, else a new one. */
  const sessionOf = (request: IncomingMessage, response: ServerResponse) => {
    const cookie = cookiesOf(request).get(SESSION);
    const known = cookie === undefined ? undefined : sessions.get(cookie);
    if (cookie !== undefined && known !== undefined) return known;
    const id = randomBytes(16).toString("hex");
    const token = randomBytes(48).toString("base64url");
    sessions.set(id, token);
    response.setHeader(
      "Set-Cookie",
      `${SESSION}=${id}; path=/; secure; HttpOnly; SameSite=Lax`,
    );
    return token;
  };

  /** What Rails says to a write it does not take, or null where it takes it. */
  const refusal = (said: ReturnType<typeof carried>): Answer | null => {
    if (said.origin !== null && said.origin !== ORIGIN)
      return {
        status: 422,
        body: {
          success: false,
          error: "ActionController::InvalidAuthenticityToken",
          message: `HTTP Origin header (${said.origin}) didn't match request.base_url (${ORIGIN})`,
        },
      };
    if (said.session !== "right" || said.token !== "right")
      return {
        status: 422,
        body: {
          success: false,
          error: "ActionController::InvalidAuthenticityToken",
          message: "Can't verify CSRF token authenticity.",
        },
      };
    return null;
  };

  /** The posts of a search that a test has added to the stand-in's own, newest first. */
  const addedTo = (tags: string): number[] => {
    const url = new URL("/posts.json", ORIGIN);
    url.searchParams.set("tags", tags);
    url.searchParams.set("limit", "200");
    const found = api.answer("GET", url)?.body as { id: number }[];
    return found.map(({ id }) => id).filter((id) => !POSTS.has(id));
  };

  const answer: RequestListener = (request, response) => {
    const method = request.method ?? "GET";
    const asked = new URL(request.url ?? "/", ORIGIN);

    if (asked.pathname.endsWith(".json")) {
      const said = carried(request);
      const answered: Answer = (method !== "GET" && refusal(said)) ||
        api.answer(method, asked) || {
          status: 404,
          body: { success: false, message: "Not Found" },
        };
      requests.push({
        method,
        url: `${asked.pathname}${asked.search}`,
        ...said,
        status: answered.status,
      });
      json(response, answered);
      return;
    }

    const tags = asked.searchParams.get("tags");
    const page = asked.searchParams.get("page");
    const post = asked.pathname.match(/^\/posts\/(\d+)$/);
    let html: string | null = null;
    if (asked.pathname === "/" || asked.pathname === "/posts") {
      const at = Number(page ?? 1);
      html = postsPage({
        tags: tags ?? "",
        user,
        page: at,
        added: at === 1 ? addedTo(tags ?? "") : [],
        csrfToken: sessionOf(request, response),
        theme: standIn.theme,
      });
    } else if (post) {
      html = postPage({
        id: Number(post[1]),
        tags: asked.searchParams.get("q") ?? "",
        user,
        csrfToken: sessionOf(request, response),
        theme: standIn.theme,
      });
    }
    // Only its pages are written down: not the icon Firefox asks for.
    if (!html) {
      response.writeHead(404, { "Content-Type": "text/plain" });
      response.end("Not Found");
      return;
    }
    visited.push({ path: asked.pathname, tags, page });
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(html);
  };
  const standIn: DanbooruStandIn = {
    answer,
    visited,
    requests,
    theme: "dark",
    api,
    carried,
  };
  return standIn;
}

/** Open Danbooru's `path` and wait for the tool's bar, which the content script draws. */
export async function openDanbooru(driver: WebDriver, path: string): Promise<void> {
  await driver.get(`https://${DANBOORU}${path}`);
  try {
    await driver.wait(
      until.elementLocated(By.css("#dbx-toolbar #search-box-form")),
      10_000,
    );
  } catch (error) {
    const root = await driver.executeScript(
      "return document.documentElement.outerHTML",
    );
    throw new Error(
      `The filter bar was not drawn at ${await driver.getCurrentUrl()}:\n${String(root).slice(0, 2000)}`,
      { cause: error },
    );
  }
}

export type CdnStandIn = {
  answer: RequestListener;
  /** The path of every file asked for, in the order it was. */
  asked: string[];
};

/**
 * Danbooru's CDN: each post's files, a sample and the original of a
 * picture, each a PNG of its own size, and the video as a moment of sound.
 */
export function standInCdn(): CdnStandIn {
  const asked: string[] = [];
  const made = new Map<string, { type: string; body: Buffer }>();
  const files = new Map<string, () => { type: string; body: Buffer }>();
  for (const post of POSTS.values()) {
    const colour = [(post.id * 37) % 256, (post.id * 91) % 256, (post.id * 53) % 256];
    const ratio = post.image_height / post.image_width;
    if (post.file_ext === "mp4") {
      files.set(new URL(post.file_url).pathname, () => ({
        type: "audio/wav",
        body: wav(1),
      }));
      continue;
    }
    files.set(new URL(post.file_url).pathname, () => ({
      type: "image/png",
      body: png(post.image_width, post.image_height, colour),
    }));
    if (post.large_file_url !== post.file_url)
      files.set(new URL(post.large_file_url).pathname, () => ({
        type: "image/png",
        body: png(850, Math.round(850 * ratio), colour),
      }));
  }

  const answer: RequestListener = (request, response) => {
    const path = new URL(request.url ?? "/", `https://${CDN}`).pathname;
    asked.push(path);
    const make = files.get(path);
    if (!make) {
      response.writeHead(404, { "Content-Type": "text/plain" });
      response.end("Not Found");
      return;
    }
    const file = made.get(path) ?? make();
    made.set(path, file);
    response.writeHead(200, {
      "Content-Type": file.type,
      "Content-Length": file.body.length,
    });
    response.end(file.body);
  };
  return { answer, asked };
}
