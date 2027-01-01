// The stand-in X, which the tests' proxy answers `https://x.com/` with
// (`startFirefox({ sites })`). Its pages are the unit tests'
// (`src/test/x.ts`): a post's page, at its own address and at X's
// `/i/status/<id>`, the view of its picture, and a list of posts, built after the markup of X's
// classic client, which X serves the owner signed in. Each page runs the
// stand-in's script (`xScript`), which does what X's page does on a click
// and tells the server what was done: the server keeps it, as X keeps a
// like, so that the page shows it when it is opened again. Signed out
// (`signedOut`), it serves the new client's post instead, as X does.
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import {
  X_PICTURE,
  X_PICTURED,
  X_POSTS,
  type XAction,
  xArticle,
  type XBehaviour,
  type XDone,
  type XPost,
  type XWait,
  xListPage,
  xPicturePage,
  xPostPage,
  xScript,
} from "../../src/test/x.ts";
import { png } from "./media.ts";

export const X = "x.com";
/** Where X keeps the posts' pictures and the posters'. */
export const X_FILES = "pbs.twimg.com";

/** What answers X's host of files: a picture of one colour for each. */
export const xFiles: RequestListener = (_request, response) => {
  response.writeHead(200, { "Content-Type": "image/png" });
  response.end(png(60, 40, [47, 72, 88]));
};

/** A page that was asked for, by its path. */
export type XVisit = { path: string };

export type XStandIn = {
  /** What answers the host, for the proxy. */
  answer: RequestListener;
  /** Every page asked for, in the order it was. */
  visited: XVisit[];
  /** What X's page did, in the order it was done. */
  done: XDone[];
  /** The posts as they stand now: liked, reposted. */
  posts: Map<string, XPost>;
  /** The posters the owner follows. */
  following: Set<string>;
  /** Whether X is signed out: its pages are the new client's. */
  signedOut: boolean;
  /** The colour the account chose for its X, where it is not X's blue. */
  accent?: string;
  /** What X's page never answers, as one whose request hangs. */
  never: XAction[];
  /**
   * What X's page waits for before it draws a post and opens or closes a menu,
   * as a client's page does; none, and the post comes in the page itself.
   */
  waits: XWait[];
  /** Whether X's page goes to another post without a load, as its client follows the browser's Back. */
  goes: boolean;
  /** How long the server takes over each thing done, in ms: one cut off meanwhile is not done. */
  takes: number;
  /** The content security policy of X's pages, where a test gives them one. */
  policy?: string;
};

/**
 * Where X's client sends each thing it does, as it has long been known to:
 * the tool reads the end of these names alone.
 */
const REQUESTS: Record<XAction, string> = {
  like: "/i/api/graphql/stand-in/FavoriteTweet",
  unlike: "/i/api/graphql/stand-in/UnfavoriteTweet",
  repost: "/i/api/graphql/stand-in/CreateRetweet",
  unrepost: "/i/api/graphql/stand-in/DeleteRetweet",
  follow: "/i/api/1.1/friendships/create.json",
  unfollow: "/i/api/1.1/friendships/destroy.json",
  quote: "/i/api/graphql/stand-in/CreateTweet",
};

function send(response: ServerResponse, status: number, type: string, body: string) {
  response.writeHead(status, { "Content-Type": type });
  response.end(body);
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * The stand-in's script in the page, with what the owner follows, what X
 * never answers and what its page waits for: it tells
 * the server what it did, one report after the other, so that the server
 * hears them in the order they were done (two requests at once may arrive
 * either way round).
 */
function scriptOf({ following, never, waits, goes }: XStandIn): string {
  const behaviour = JSON.stringify({
    following: [...following],
    never,
    waits,
    goes,
  } satisfies XBehaviour);
  return `<script>
(() => {
  const requests = ${JSON.stringify(REQUESTS)};
  let reported = Promise.resolve();
  const report = (done) => {
    reported = reported.then(() => fetch(requests[done.action], {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(done),
    })).catch(() => undefined);
  };
  const read = async (path) => {
    const response = await fetch("/stand-in/posts" + path);
    return response.ok ? response.text() : null;
  };
  (${xScript.toString()})(document, report, ${behaviour}, read);
})();
</script>`;
}

/** Keep what X's page did, as X keeps it. */
function keep(standIn: XStandIn, done: XDone) {
  standIn.done.push(done);
  if ("user" in done) {
    if (done.action === "follow") standIn.following.add(done.user);
    else standIn.following.delete(done.user);
    return;
  }
  const post = standIn.posts.get(done.id);
  if (!post) return;
  if (done.action === "like" || done.action === "unlike")
    standIn.posts.set(done.id, { ...post, liked: done.action === "like" });
  if (done.action === "repost" || done.action === "unrepost")
    standIn.posts.set(done.id, { ...post, reposted: done.action === "repost" });
}

export function standInX({ following = [] }: { following?: string[] } = {}): XStandIn {
  const standIn: XStandIn = {
    answer: () => undefined,
    visited: [],
    done: [],
    posts: new Map(
      [
        ...Object.values(X_POSTS),
        X_PICTURE.post,
        ...X_PICTURE.replies,
        ...Object.values(X_PICTURED),
      ].map((post) => [post.id, { ...post }]),
    ),
    following: new Set(following),
    signedOut: false,
    never: [],
    waits: [],
    goes: false,
    takes: 0,
  };
  const postAt = (path: string) => {
    const status = /^\/(?:\w{1,15}|i)\/status\/(\d+)$/.exec(path);
    return status?.[1] ? standIn.posts.get(status[1]) : undefined;
  };
  standIn.answer = (request, response) => {
    const asked = new URL(request.url ?? "/", `https://${X}`);
    if (request.method === "POST" && Object.values(REQUESTS).includes(asked.pathname)) {
      bodyOf(request).then(
        (body) =>
          setTimeout(() => {
            // The page was left before X had answered: it is not done.
            if (response.destroyed) return;
            keep(standIn, JSON.parse(body) as XDone);
            send(response, 200, "application/json", "{}");
          }, standIn.takes),
        () => send(response, 400, "text/plain", "Bad Request"),
      );
      return;
    }
    // A post as X's client reads it, which goes to it without a load.
    if (asked.pathname.startsWith("/stand-in/posts/")) {
      const read = postAt(asked.pathname.slice("/stand-in/posts".length));
      if (read) send(response, 200, "text/html", xArticle(read, { current: true }));
      else send(response, 404, "text/plain", "Not Found");
      return;
    }
    const script = scriptOf(standIn);
    let html: string | null = null;
    const { pathname } = asked;
    // The view of a post's picture is its address with this at the end.
    const view = "/photo/1";
    const post = postAt(
      pathname.endsWith(view) ? pathname.slice(0, -view.length) : pathname,
    );
    const { signedOut, accent } = standIn;
    /** The posts as they stand now. */
    const now = (posts: readonly XPost[]) =>
      posts.map((one) => standIn.posts.get(one.id) ?? one);
    if (post && pathname.endsWith(view) && !signedOut)
      html = xPicturePage(post, now(X_PICTURE.replies), { accent, script });
    else if (post)
      html = xPostPage(post, {
        signedOut,
        accent,
        script,
        undrawn: standIn.waits.length > 0,
      });
    else if (pathname === "/home" && !signedOut)
      html = xListPage(now(Object.values(X_POSTS)), { accent, script });
    else if (asked.pathname === "/pictures" && !signedOut)
      html = xListPage(now(Object.values(X_PICTURED)), { accent, script });
    if (!html) {
      send(response, 404, "text/plain", "Not Found");
      return;
    }
    standIn.visited.push({ path: pathname });
    if (standIn.policy) response.setHeader("Content-Security-Policy", standIn.policy);
    send(response, 200, "text/html; charset=utf-8", html);
  };
  return standIn;
}
