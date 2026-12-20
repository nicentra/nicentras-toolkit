// The stand-in Danbooru, which the tests' proxy answers
// `https://danbooru.donmai.us/` with (`startFirefox({ sites })`). Its pages are
// the unit tests' (`src/test/danbooru.ts`): built after the real markup, with
// what the tool reads and made-up tags, signed in as a made-up account.
import type { RequestListener } from "node:http";
import {
  DANBOORU_USER,
  type DanbooruUser,
  postPage,
  postsPage,
} from "../../src/test/danbooru";

/** A page that was asked for: its path, and the tags it searched, if any. */
export type Visit = { path: string; tags: string | null };

export type DanbooruStandIn = {
  /** What answers a request for the site, for the proxy. */
  answer: RequestListener;
  /** Every page asked for, in the order it was. */
  visited: Visit[];
};

export const DANBOORU = "danbooru.donmai.us";

export function standInDanbooru({
  user = DANBOORU_USER,
}: { user?: DanbooruUser } = {}): DanbooruStandIn {
  const visited: Visit[] = [];
  const answer: RequestListener = (request, response) => {
    const asked = new URL(request.url ?? "/", `https://${DANBOORU}`);
    const tags = asked.searchParams.get("tags");
    const post = asked.pathname.match(/^\/posts\/(\d+)$/);
    let html: string | null = null;
    if (asked.pathname === "/" || asked.pathname === "/posts") {
      html = postsPage({ tags: tags ?? "", user });
    } else if (post) {
      html = postPage({
        id: Number(post[1]),
        tags: asked.searchParams.get("q") ?? "",
        user,
      });
    }
    // Only its pages are written down: not the icon Firefox asks for.
    if (!html) {
      response.writeHead(404, { "Content-Type": "text/plain" });
      response.end("Not Found");
      return;
    }
    visited.push({ path: asked.pathname, tags });
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(html);
  };
  return { answer, visited };
}
