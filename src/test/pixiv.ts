// The stand-in pixiv: an artwork's page, built after the markup seen signed
// out (#76: `pixiv-real/` of its brief), with only what Pixiv nHanced reads
// and clicks, and made-up works and artists; and what pixiv answers of the
// requests its own code sends (read from it, #80's brief: `NOTES.md`).
//
// Signed in, what pixiv's code draws is derived, not seen:
// - the heart of a work not bookmarked is a button (`gtm-main-bookmark`),
//   and of a work bookmarked a link to the bookmark's edit page, filled in
//   pixiv's red;
// - Follow is pixiv's charcoal button with the artist's id
//   (`data-gtm-user-id`), `disabled` until the page's script knows whether
//   the artist is followed (it asks `/ajax/user/<id>`, as pixiv's does),
//   then `data-variant="Default"` where they are and "Primary" where not;
//   a click on it follows, or unfollows an artist followed.
// - The page's words are in English, or in Japanese (`lang: "ja"`), so that
//   the tool is seen to read none of them.
//
// The page's own script (`pixivScript`) does what pixiv's does: a click on
// Follow sends the follow with the page's token, or the unfollow; a click on
// the heart bookmarks the work and draws it filled; a click on another work
// goes there without a load, drawing the page anew from the server's. The
// server's side (`standInPixiv`) checks the session and the token, and
// writes down what was done and what was asked. The unit tests run both in
// their document, the server's side in place of `fetch`; the browser tests'
// stand-in serves them. The browser tests' Node reads this file as it is,
// with the two it imports, and `pixivScript` is put into the page as its own
// source. The works and pixiv's answers of them are `pixiv-works.ts`, and a
// page that lists works, the followed feed, is `pixiv-list.ts`.

import {
  feedItem,
  feedPage,
  PIXIV_FEED_PATH,
  PIXIV_R18_FEED_PATH,
} from "./pixiv-list.ts";
import {
  illustAnswer,
  pagesAnswer,
  PIXIV_FEED,
  PIXIV_OTHER_WORK,
  PIXIV_WORK,
  type PixivWork,
  ugoiraAnswer,
} from "./pixiv-works.ts";

export { PIXIV_FEED_PATH, PIXIV_R18_FEED_PATH } from "./pixiv-list.ts";
export {
  PIXIV_FEED,
  PIXIV_OTHER_WORK,
  PIXIV_WORK,
  type PixivWork,
  pixivWorks,
} from "./pixiv-works.ts";

/** The page's token, which pixiv's code sends as `x-csrf-token`. */
export const PIXIV_TOKEN = "a made up token of the page";

/** The cookie of a browser signed in to pixiv. */
export const PIXIV_SESSION = { name: "PHPSESSID", value: "signed-in-for-the-test" };

/** The made-up account signed in. */
export const PIXIV_ACCOUNT = "70000099";

/** What pixiv did: a bookmark added or taken back, an artist followed or unfollowed. */
export type PixivDone =
  | { action: "bookmark" | "unbookmark"; id: number }
  | { action: "follow" | "unfollow"; userId: string };

/** The page's words, in the languages the stand-in speaks. */
export type PixivLanguage = "en" | "ja";

const WORDS = {
  en: { like: "Like", follow: "Follow", following: "Following", more: "Other works" },
  ja: {
    like: "いいね！",
    follow: "フォローする",
    following: "フォロー中",
    more: "その他の作品",
  },
} as const;

const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** pixiv's heart, a 32-pixel square, filled in pixiv's red where the work is bookmarked. */
const heartSvg = (full: boolean) =>
  `<svg viewBox="0 0 32 32" width="32" height="32"><path fill="currentColor" d="M21,5.5 C24.87,5.5 28,8.63 28,12.5 C28,18.27 24.3,23.15 17.22,27.11 C16.46,27.53 15.54,27.53 14.78,27.11 C7.7,23.15 4,18.27 4,12.5 C4,8.63 7.13,5.5 11,5.5 C12.83,5.5 14.62,6.41 16,7.83 C17.38,6.41 19.17,5.5 21,5.5 Z"></path><path fill="${full ? "#ff4060" : "#ffffff"}" d="M16,11.33 C15.09,9.28 13.05,7.5 11,7.5 C8.24,7.5 6,9.74 6,12.5 C6,17.44 9.25,21.73 15.76,25.36 C15.91,25.45 16.09,25.45 16.24,25.36 C22.75,21.73 26,17.44 26,12.5 C26,9.74 23.76,7.5 21,7.5 C18.95,7.5 16.91,9.28 16,11.33 Z"></path></svg>`;

/** The heart of a work, as pixiv draws it signed in: a button, or a link to the bookmark's edit page. */
function heart(work: PixivWork, full: boolean): string {
  return full
    ? `<a href="/bookmark_add.php?type=illust&amp;illust_id=${work.id}" class="sc-d9289f76-1 ebkyxS">${heartSvg(true)}</a>`
    : `<button type="button" class="sc-d9289f76-0 ebkyxS gtm-main-bookmark">${heartSvg(false)}</button>`;
}

/** What Next.js leaves in a page of pixiv's: whether it is signed in, as whom, and the token. */
function nextData(signedIn: boolean): string {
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
  return `<script id="__NEXT_DATA__" type="application/json">${data.replaceAll("<", "\\u003c")}</script>`;
}

/**
 * A work's page, `/artworks/<id>`, signed in or not, the work bookmarked or
 * not and its artist followed or not, in a language; with a link to each of
 * `others`, which the page's script goes to without a load.
 */
export function pixivPage(
  work: PixivWork,
  {
    signedIn = true,
    bookmarked = false,
    lang = "en" as PixivLanguage,
    others = [] as PixivWork[],
    script = "",
  } = {},
): string {
  const words = WORDS[lang];
  // Signed out, Follow is pixiv's other button, which asks to sign in.
  const follow = signedIn
    ? `<button data-variant="Primary" data-size="S" disabled data-gtm-user-id="${work.userId}" data-click-action="click" data-click-label="follow" class="charcoal-button gtm-undefined">${words.follow}</button>`
    : `<button data-click-action="click" data-click-label="follow" class="charcoal-button gtm-undefined">${words.follow}</button>`;
  const more = others
    .map(
      (other) =>
        `<li><a data-gtm-value="${other.id}" data-gtm-user-id="${other.userId}" href="/${lang === "en" ? "en/" : ""}artworks/${other.id}">${escape(other.title)}</a></li>`,
    )
    .join("");
  return `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="utf-8">
<title>#${escape(work.title)} - pixiv</title>
<style>
  body { margin: 0; background: #ffffff; color: #1f1f1f; font: 14px/22px sans-serif; }
  .stand-in-page { display: flex; gap: 24px; max-width: 1224px; margin: 0 auto; padding: 24px; }
  main { flex: 1; }
  figure { margin: 0; display: grid; place-items: center; height: 480px; border-radius: 8px; background: #f5f5f5; }
  .sc-965831fb-0 { display: flex; align-items: center; justify-content: flex-end; gap: 24px; height: 56px; padding: 0 16px; color: #858585; }
  .sc-965831fb-2, .sc-965831fb-3, .sc-965831fb-5 { display: flex; align-items: center; }
  .sc-d9289f76-0, .sc-d9289f76-1 { display: block; box-sizing: content-box; padding: 0; color: inherit; background: none; border: none; line-height: 1; height: 32px; cursor: pointer; }
  .style_button__c7Nvf { display: flex; gap: 4px; align-items: center; border: none; background: none; color: inherit; font: bold 14px/22px sans-serif; }
  aside { width: 320px; }
  .charcoal-button { border-radius: 999px; padding: 4px 24px; border: 0; font: bold 14px/22px sans-serif; background: #0096fa; color: #ffffff; }
  .charcoal-button[data-variant="Default"] { background: rgba(0, 0, 0, 0.04); color: #5c5c5c; }
  .charcoal-button:disabled { opacity: 0.32; }
</style>
</head><body>
<div class="stand-in-page">
<main><figure><div role="presentation" class="sc-stand-in-artwork">${escape(work.title)}</div></figure>
<section class="sc-965831fb-0 ktBkio"><div class="sc-965831fb-2 bQzqun"><button type="button" aria-haspopup="true">⇪</button></div><div class="sc-965831fb-3 htqARa">${heart(work, signedIn && bookmarked)}</div><div class="sc-965831fb-5 JsInw"><button type="button" class="style_button__c7Nvf"><span>${words.like}</span></button></div></section>
<h1>${escape(work.title)}</h1></main>
<aside><div class="sc-5049302d-0"><h2><div><a data-gtm-value="${work.userId}" href="/en/users/${work.userId}"><img alt="${escape(work.userName)}"></a><div class="sc-5049302d-5"><a class="sc-5049302d-6" data-gtm-value="${work.userId}" href="/en/users/${work.userId}"><div>${escape(work.userName)}</div></a></div></div></h2>${follow}<a href="/en/users/${work.userId}/artworks">View all works</a></div>
<nav aria-label="${words.more}"><ul>${more}</ul></nav></aside>
</div>
${nextData(signedIn)}
${script}
</body></html>`;
}

/** How the page's script behaves beyond pixiv's own. */
export type PixivBehaviour = {
  /** How long, in ms, the page's code takes no click: it is not running yet. */
  readyAfter?: number;
  /**
   * Whether the page's code waits for a timer and a frame before it asks
   * whether the artist is followed, and before it draws Follow.
   */
  waits?: boolean;
};

/**
 * What pixiv's page does: it asks whether the artist is followed and draws
 * Follow so; a click on Follow follows, or unfollows an artist followed; a
 * click on the heart bookmarks the work and draws the heart filled; a click
 * on another work goes there without a load. Gives back what stops it.
 */
export function pixivScript(
  document: Document,
  { readyAfter = 0, waits = false }: PixivBehaviour = {},
): () => void {
  const later = (go: () => void) => {
    if (waits) setTimeout(() => requestAnimationFrame(() => go()), 0);
    else go();
  };
  const ready = Date.now() + readyAfter;
  const words =
    document.documentElement.lang === "ja"
      ? { follow: "フォローする", following: "フォロー中" }
      : { follow: "Follow", following: "Following" };
  const token = (): string => {
    const data = JSON.parse(
      document.getElementById("__NEXT_DATA__")?.textContent ?? "{}",
    ) as { props: { pageProps: { serverSerializedPreloadedState: string } } };
    const { api } = JSON.parse(data.props.pageProps.serverSerializedPreloadedState) as {
      api: { token: string };
    };
    return api.token;
  };
  const send = (path: string, type: string, body: string) =>
    fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        "Content-Type": type,
        "x-csrf-token": token(),
      },
      body,
    }).then((response) => response.json() as Promise<unknown>);
  const form = "application/x-www-form-urlencoded; charset=utf-8";
  const draw = (button: Element, followed: boolean) => {
    button.setAttribute("data-variant", followed ? "Default" : "Primary");
    button.textContent = followed ? words.following : words.follow;
    button.removeAttribute("disabled");
  };
  // As pixiv's page does once it runs: it asks whether each artist shown is followed.
  const learn = () => {
    for (const button of document.querySelectorAll(
      'button[data-click-label="follow"][data-gtm-user-id]',
    )) {
      const userId = button.getAttribute("data-gtm-user-id") ?? "";
      void fetch(`/ajax/user/${userId}`, { credentials: "same-origin" })
        .then(
          (response) => response.json() as Promise<{ body?: { isFollowed?: boolean } }>,
        )
        .then((answer) => later(() => draw(button, answer.body?.isFollowed === true)));
    }
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || Date.now() < ready) return;
    const follow = target.closest(
      'button[data-click-label="follow"][data-gtm-user-id]',
    );
    if (follow instanceof HTMLButtonElement && !follow.disabled) {
      const userId = follow.getAttribute("data-gtm-user-id") ?? "";
      const followed = follow.getAttribute("data-variant") === "Default";
      follow.disabled = true;
      void (
        followed
          ? send(
              "/rpc_group_setting.php",
              form,
              new URLSearchParams({
                mode: "del",
                type: "bookuser",
                id: userId,
              }).toString(),
            ).then((answer) => (answer as { user_id?: string }).user_id === userId)
          : send(
              "/bookmark_add.php",
              form,
              new URLSearchParams({
                mode: "add",
                type: "user",
                user_id: userId,
                tag: "",
                restrict: "0",
                format: "json",
              }).toString(),
            ).then((answer) => Array.isArray(answer) && answer.length === 0)
      ).then((took) => later(() => draw(follow, took ? !followed : followed)));
      return;
    }
    const heart = target.closest("button.gtm-main-bookmark");
    if (heart) {
      const id = /\/artworks\/(\d+)/.exec(document.location.pathname)?.[1] ?? "";
      void send(
        "/ajax/illusts/bookmarks/add",
        "application/json; charset=utf-8",
        JSON.stringify({ illust_id: id, restrict: 0, comment: "", tags: [] }),
      ).then((answer) => {
        if ((answer as { error?: boolean }).error !== false) return;
        const link = document.createElement("a");
        link.href = `/bookmark_add.php?type=illust&illust_id=${id}`;
        link.className = "sc-d9289f76-1 ebkyxS";
        link.append(...[...heart.childNodes].map((node) => node.cloneNode(true)));
        link.querySelectorAll("path")[1]?.setAttribute("fill", "#ff4060");
        heart.replaceWith(link);
      });
      return;
    }
    const other = target.closest('nav a[href*="/artworks/"]');
    if (other) {
      // Another work, without a load: its page drawn in place of this one's.
      event.preventDefault();
      const href = other.getAttribute("href") ?? "";
      void fetch(href, { credentials: "same-origin" })
        .then((response) => response.text())
        .then((html) => {
          const page = new DOMParser().parseFromString(html, "text/html");
          for (const part of ["main", "aside"]) {
            const now = document.querySelector(part);
            const next = page.querySelector(part);
            if (now && next) now.replaceWith(document.importNode(next, true));
          }
          history.pushState(null, "", href);
          learn();
        });
    }
  };
  document.addEventListener("click", onClick);
  later(learn);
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
  /** The pages of the followed feed, each its works, which a test may change. */
  feed: readonly (readonly PixivWork[])[];
  /** What pixiv did, in the order it was done. */
  done: PixivDone[];
  /** The works bookmarked, by their id, with the bookmark's id. */
  bookmarks: Map<number, string>;
  /** The artists followed. */
  following: Set<string>;
  /** The writes refused, for want of the session or of the token. */
  refused: string[];
  /** The kinds of write that are taken and change nothing, which a test may change. */
  ignore: ("bookmark" | "follow")[];
  /** Every request, by its method and path, and whether it carried the session's cookie. */
  asked: { method: string; path: string; signedIn: boolean }[];
};

/**
 * The stand-in's server side: a work's page and the followed feed (`script`
 * in them, for a browser), the work as `/ajax/illust/<id>` gives it, its
 * images, a ugoira's frames, and its bookmark as
 * `/ajax/illust/<id>/bookmarkData` does, an artist as `/ajax/user/<id>`
 * does, a bookmark added or taken back, and a follow or an unfollow, each
 * write only with the session's cookie and the page's token. A write of a
 * kind in `ignore` is taken and changes nothing: pixiv never shows it done.
 */
export function standInPixiv({
  works = [PIXIV_WORK, PIXIV_OTHER_WORK],
  feed = PIXIV_FEED,
  bookmarked = [],
  following = [],
  lang = "en",
  ignore = [],
  script = "",
}: {
  works?: PixivWork[];
  /** The pages of the followed feed, each its works. */
  feed?: readonly (readonly PixivWork[])[];
  bookmarked?: number[];
  following?: string[];
  lang?: PixivLanguage;
  ignore?: PixivStandIn["ignore"];
  script?: string;
} = {}): PixivStandIn {
  let next = 5_000;
  const standIn: PixivStandIn = {
    answer: () => ({ status: 500, type: "text/plain", body: "" }),
    feed,
    done: [],
    bookmarks: new Map(bookmarked.map((id) => [id, String(next++)])),
    following: new Set(following),
    refused: [],
    ignore,
    asked: [],
  };
  const json = (body: unknown, status = 200): PixivAnswer => ({
    status,
    type: "application/json",
    body: JSON.stringify(body),
  });
  const ok = (body: unknown) => json({ error: false, message: "", body });
  const fail = (message: string, status = 400) =>
    json({ error: true, message, body: [] }, status);

  standIn.answer = ({ method, path, headers, body }) => {
    const url = new URL(path, "https://www.pixiv.net");
    const signedIn = (headers.cookie ?? "")
      .split(/;\s*/)
      .includes(`${PIXIV_SESSION.name}=${PIXIV_SESSION.value}`);
    standIn.asked.push({ method, path: url.pathname, signedIn });
    const work = (id: string | null | undefined) =>
      [...works, ...standIn.feed.flat()].find((each) => String(each.id) === id);
    const bookmarkOf = (shown: PixivWork) => {
      const id = signedIn ? standIn.bookmarks.get(shown.id) : undefined;
      return id ? { id, private: false } : null;
    };

    const page = /^(?:\/[a-z]{2}(?:-[a-z\d]{2,3})?)?\/artworks\/(\d+)$/.exec(
      url.pathname,
    );
    if (method === "GET" && page) {
      const shown = work(page[1]);
      if (!shown) return { status: 404, type: "text/html", body: "Not Found" };
      return {
        status: 200,
        type: "text/html; charset=utf-8",
        body: pixivPage(shown, {
          signedIn,
          bookmarked: !!bookmarkOf(shown),
          lang,
          others: works.filter((each) => each !== shown),
          script,
        }),
      };
    }
    const list = /^(?:\/en)?(\/bookmark_new_illust.*)$/.exec(url.pathname)?.[1];
    if (
      method === "GET" &&
      (list === PIXIV_FEED_PATH || list === PIXIV_R18_FEED_PATH)
    ) {
      const r18 = list === PIXIV_R18_FEED_PATH;
      const pages = standIn.feed.map((each) =>
        each.filter(({ xRestrict }) => !r18 || xRestrict),
      );
      const shown = Number(url.searchParams.get("p") ?? 1);
      return {
        status: 200,
        type: "text/html; charset=utf-8",
        body: feedPage({
          path: list,
          items: (pages[shown - 1] ?? [])
            .map((each) =>
              feedItem(each, {
                bookmark: bookmarkOf(each)?.id ?? null,
                signedIn,
                lang,
                escape,
              }),
            )
            .join(""),
          page: shown,
          pages: pages.length,
          lang,
          data: nextData(signedIn),
          script,
        }),
      };
    }
    const more = /^\/ajax\/illust\/(\d+)\/(pages|ugoira_meta)$/.exec(url.pathname);
    if (method === "GET" && more) {
      const shown = work(more[1]);
      if (!shown) return fail("Work has been deleted or the ID does not exist.", 404);
      if (more[2] === "pages") return ok(pagesAnswer(shown));
      return shown.frames ? ok(ugoiraAnswer(shown)) : fail("Not a ugoira", 404);
    }
    const illust = /^\/ajax\/illust\/(\d+)(\/bookmarkData)?$/.exec(url.pathname);
    if (method === "GET" && illust) {
      const shown = work(illust[1]);
      if (!shown) return fail("Work has been deleted or the ID does not exist.", 404);
      // Signed out, as seen: an error.
      if (illust[2])
        return signedIn
          ? ok({ isBookmarkable: true, bookmarkData: bookmarkOf(shown) })
          : fail("An unknown error occurred");
      const english = url.searchParams.get("lang") === "en";
      return ok(illustAnswer(shown, bookmarkOf(shown), { english }));
    }
    const user = /^\/ajax\/user\/(\d+)$/.exec(url.pathname);
    if (method === "GET" && user?.[1]) {
      const artist = [...works, ...standIn.feed.flat()].find(
        (each) => each.userId === user[1],
      );
      if (!artist) return fail("User not found", 404);
      return ok({
        userId: artist.userId,
        name: artist.userName,
        isFollowed: signedIn && standIn.following.has(artist.userId),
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
      if (!ignore.includes("bookmark")) {
        standIn.bookmarks.set(shown.id, id);
        standIn.done.push({ action: "bookmark", id: shown.id });
      }
      return ok({ last_bookmark_id: id });
    }
    if (url.pathname === "/ajax/illusts/bookmarks/delete") {
      const bookmark = new URLSearchParams(body).get("bookmark_id");
      const entry = [...standIn.bookmarks].find(([, id]) => id === bookmark);
      if (!entry) return fail("Invalid request");
      if (!ignore.includes("bookmark")) {
        standIn.bookmarks.delete(entry[0]);
        standIn.done.push({ action: "unbookmark", id: entry[0] });
      }
      return ok([]);
    }
    if (url.pathname === "/bookmark_add.php") {
      const form = new URLSearchParams(body);
      const userId = form.get("user_id") ?? "";
      if (form.get("mode") !== "add" || form.get("type") !== "user" || !userId)
        return json({ error: true });
      if (!ignore.includes("follow")) {
        standIn.following.add(userId);
        standIn.done.push({ action: "follow", userId });
      }
      return json([]);
    }
    if (url.pathname === "/rpc_group_setting.php") {
      const form = new URLSearchParams(body);
      const userId = form.get("id") ?? "";
      if (form.get("mode") !== "del" || form.get("type") !== "bookuser")
        return json({ error: true });
      standIn.following.delete(userId);
      standIn.done.push({ action: "unfollow", userId });
      return json({ user_id: userId });
    }
    return { status: 404, type: "text/plain", body: "Not Found" };
  };
  return standIn;
}
