// The stand-in pixiv: a work's page, built after the markup seen signed out
// (#76: `pixiv-real/` of the brief), with only what Danbooru nHanced reads
// and clicks, and a made-up work and artist; and what pixiv answers of the
// requests its own code sends (read from it): the work, a bookmark added or
// taken back, and a follow. Signed in, a work bookmarked and an artist
// followed are derived: `bookmarkData` is `{id, private}`, the button says
// "Following".
//
// The page's own script (`pixivScript`) does what pixiv's does on a click of
// Follow: it sends the follow with the page's token and, once pixiv takes
// it, says "Following". The server's side (`standInPixiv`) checks the
// session and the token, and writes down what was done. The unit tests run
// both in their document, the server's side in place of `fetch`; the browser
// tests' stand-in serves them. It imports nothing: the browser tests' Node
// reads this file as it is, and `pixivScript` is put into the page as its
// own source.

/** A made-up work of pixiv's, and its artist: the source of the stand-in Danbooru's post 1001. */
export type PixivWork = { id: number; title: string; userId: string; userName: string };

export const PIXIV_WORK: PixivWork = {
  id: 9001,
  title: "A made-up lighthouse",
  userId: "70000001",
  userName: "Made-up Painter",
};

/** The page's token, which pixiv's code sends as `x-csrf-token`. */
export const PIXIV_TOKEN = "a made up token of the page";

/** The cookie of a browser signed in to pixiv. */
export const PIXIV_SESSION = { name: "PHPSESSID", value: "signed-in-for-the-test" };

/** The made-up account signed in. */
export const PIXIV_ACCOUNT = "70000099";

/** What pixiv did: a bookmark added or taken back, an artist followed. */
export type PixivDone =
  | { action: "bookmark" | "unbookmark"; id: number }
  | { action: "follow"; userId: string };

const escape = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** A work's page, `/artworks/<id>`, signed in or not, with its artist followed or not. */
export function pixivPage(
  work: PixivWork,
  { signedIn = true, followed = false, script = "" } = {},
): string {
  const state = JSON.stringify({
    api: { token: PIXIV_TOKEN },
    userData: { self: signedIn ? { id: PIXIV_ACCOUNT } : null },
  });
  const data = JSON.stringify({
    props: {
      pageProps: {
        isLoggedIn: signedIn,
        gaUserData: { login: signedIn, userId: signedIn ? PIXIV_ACCOUNT : "" },
        serverSerializedPreloadedState: state,
      },
    },
  });
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>#${escape(work.title)} - pixiv</title>
<style>
  body { background: #1f1f1f; color: #f5f5f5; font-family: sans-serif; }
  .charcoal-button { border-radius: 999px; padding: 6px 16px; border: 0; background: #0096fa; color: #fff; }
</style>
</head><body>
<main><figure><div role="presentation" class="sc-stand-in-artwork">${escape(work.title)}</div></figure>
<section><div><button type="button" class="gtm-main-bookmark" aria-label="Bookmark">♡</button></div></section></main>
<aside><div class="sc-5049302d-0"><h2><div><a href="/en/users/${work.userId}"><img alt="${escape(work.userName)}"></a><div class="sc-5049302d-5"><a class="sc-5049302d-6" data-gtm-value="${work.userId}" href="/en/users/${work.userId}"><div>${escape(work.userName)}</div></a></div></div></h2><button data-click-action="click" data-click-label="follow" class="charcoal-button gtm-undefined">${followed ? "Following" : "Follow"}</button><a href="/en/users/${work.userId}/artworks">View all works</a></div></aside>
<script id="__NEXT_DATA__" type="application/json">${data.replaceAll("<", "\\u003c")}</script>
${script}
</body></html>`;
}

/**
 * What pixiv's page does on a click of Follow: it sends the follow, as
 * pixiv's code sends it, with the page's token, and says "Following" once
 * pixiv takes it. Gives back what stops it.
 */
export function pixivScript(document: Document): () => void {
  const onClick = (event: MouseEvent) => {
    const button =
      event.target instanceof Element
        ? event.target.closest('button[data-click-label="follow"]')
        : null;
    if (button?.textContent !== "Follow") return;
    const data = JSON.parse(
      document.getElementById("__NEXT_DATA__")?.textContent ?? "{}",
    ) as { props: { pageProps: { serverSerializedPreloadedState: string } } };
    const { api } = JSON.parse(data.props.pageProps.serverSerializedPreloadedState) as {
      api: { token: string };
    };
    const link = button.parentElement?.querySelector("a[data-gtm-value]");
    const userId = link?.getAttribute("data-gtm-value") ?? "";
    void fetch("/bookmark_add.php", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
        "x-csrf-token": api.token,
      },
      body: new URLSearchParams({
        mode: "add",
        type: "user",
        user_id: userId,
        tag: "",
        restrict: "0",
        format: "json",
      }).toString(),
    })
      .then((response) => response.json())
      .then((answer: unknown) => {
        if (Array.isArray(answer) && answer.length === 0)
          button.textContent = "Following";
      });
  };
  document.addEventListener("click", onClick);
  return () => document.removeEventListener("click", onClick);
}

/** A request, as the stand-in reads it. */
export type PixivRequest = {
  method: string;
  /** Its path and query. */
  path: string;
  /** Its headers, by their names in lower case. */
  headers: Record<string, string>;
  body: string;
};

/** An answer of the stand-in. */
export type PixivAnswer = { status: number; type: string; body: string };

export type PixivStandIn = {
  answer: (request: PixivRequest) => PixivAnswer;
  /** What pixiv did, in the order it was done. */
  done: PixivDone[];
  /** The works bookmarked, by their id, with the bookmark's id. */
  bookmarks: Map<number, string>;
  /** The artists followed. */
  following: Set<string>;
  /** The writes refused, for want of the session or of the token. */
  refused: string[];
};

/**
 * The stand-in's server side: the work's page (`script` in it, for a
 * browser), the work as `/ajax/illust/<id>` gives it, a bookmark added or
 * taken back, and a follow, each write only with the session's cookie and
 * the page's token.
 */
export function standInPixiv({
  works = [PIXIV_WORK],
  bookmarked = [],
  following = [],
  script = "",
}: {
  works?: PixivWork[];
  bookmarked?: number[];
  following?: string[];
  script?: string;
} = {}): PixivStandIn {
  let next = 5_000;
  const standIn: PixivStandIn = {
    answer: () => ({ status: 500, type: "text/plain", body: "" }),
    done: [],
    bookmarks: new Map(bookmarked.map((id) => [id, String(next++)])),
    following: new Set(following),
    refused: [],
  };
  const json = (body: unknown, status = 200): PixivAnswer => ({
    status,
    type: "application/json",
    body: JSON.stringify(body),
  });
  const fail = (message: string, status = 400) =>
    json({ error: true, message, body: [] }, status);

  standIn.answer = ({ method, path, headers, body }) => {
    const url = new URL(path, "https://www.pixiv.net");
    const signedIn = (headers.cookie ?? "")
      .split(/;\s*/)
      .includes(`${PIXIV_SESSION.name}=${PIXIV_SESSION.value}`);
    const work = (id: string | null | undefined) =>
      works.find((each) => String(each.id) === id);

    const page = /^\/(?:en\/)?artworks\/(\d+)$/.exec(url.pathname);
    if (method === "GET" && page) {
      const shown = work(page[1]);
      if (!shown) return { status: 404, type: "text/html", body: "Not Found" };
      return {
        status: 200,
        type: "text/html; charset=utf-8",
        body: pixivPage(shown, {
          signedIn,
          followed: signedIn && standIn.following.has(shown.userId),
          script,
        }),
      };
    }
    const illust = /^\/ajax\/illust\/(\d+)$/.exec(url.pathname);
    if (method === "GET" && illust) {
      const shown = work(illust[1]);
      if (!shown) return fail("Work has been deleted or the ID does not exist.", 404);
      const bookmark = signedIn ? standIn.bookmarks.get(shown.id) : undefined;
      return json({
        error: false,
        message: "",
        body: {
          illustId: String(shown.id),
          illustTitle: shown.title,
          userId: shown.userId,
          userName: shown.userName,
          bookmarkData: bookmark ? { id: bookmark, private: false } : null,
        },
      });
    }

    if (method !== "POST")
      return { status: 404, type: "text/plain", body: "Not Found" };
    if (!signedIn || headers["x-csrf-token"] !== PIXIV_TOKEN) {
      standIn.refused.push(url.pathname);
      return fail("Invalid token", 403);
    }
    if (url.pathname === "/ajax/illusts/bookmarks/add") {
      let asked: { illust_id?: unknown; restrict?: unknown } = {};
      try {
        asked = JSON.parse(body) as typeof asked;
      } catch {
        return fail("Invalid request");
      }
      const shown = work(String(asked.illust_id));
      if (!shown || asked.restrict !== 0) return fail("Invalid request");
      const id = String(next++);
      standIn.bookmarks.set(shown.id, id);
      standIn.done.push({ action: "bookmark", id: shown.id });
      return json({ error: false, message: "", body: { last_bookmark_id: id } });
    }
    if (url.pathname === "/ajax/illusts/bookmarks/delete") {
      const bookmark = new URLSearchParams(body).get("bookmark_id");
      const entry = [...standIn.bookmarks].find(([, id]) => id === bookmark);
      if (!entry) return fail("Invalid request");
      standIn.bookmarks.delete(entry[0]);
      standIn.done.push({ action: "unbookmark", id: entry[0] });
      return json({ error: false, message: "", body: [] });
    }
    if (url.pathname === "/bookmark_add.php") {
      const form = new URLSearchParams(body);
      const userId = form.get("user_id") ?? "";
      if (form.get("mode") !== "add" || form.get("type") !== "user" || !userId)
        return json({ error: true });
      standIn.following.add(userId);
      standIn.done.push({ action: "follow", userId });
      return json([]);
    }
    return { status: 404, type: "text/plain", body: "Not Found" };
  };
  return standIn;
}
