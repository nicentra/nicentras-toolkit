// A page of the stand-in pixiv that lists works: the followed feed, whose
// thumbnails are the component an artist's page draws too, seen there signed
// out, and the feed itself read in pixiv's code (#95's brief): the link
// labelled `thumbnail_link`, the heart beside it, the title's own link, and
// the older pager, a `nav` of links without words. Signed in, the heart is
// derived from pixiv's code: a button labelled `bookmark_button`, whose
// `svg` is red where the work is bookmarked. So are the row of tabs over the
// feed, the list's `<ul>` and its measures, and the colours of pixiv's two
// themes (#108's brief).
//
// Its script (`pixivListScript`) does what pixiv's does: a click on a heart
// bookmarks the work or takes the bookmark back, with the button disabled
// meanwhile; a click on the pager goes to the page without a load, as
// measured: the address first, the old list still there, then none, then the
// new one. It is put into a browser's page as its own source, and runs in a
// unit test's document as it is.
import { pixivPicture, type PixivWork, pixivThumbnail } from "./pixiv-works.ts";

/** The address of the feed, and how the pages of it are asked for (`?p=2`). */
export const PIXIV_FEED_PATH = "/bookmark_new_illust.php";
/** The address of its R-18 one. */
export const PIXIV_R18_FEED_PATH = "/bookmark_new_illust_r18.php";

// pixiv's `#ff4060` and `#1f1f1f`, as a browser computes them: happy-dom
// gives a colour as it is written.
const RED = "rgb(255, 64, 96)";
const BLACK = "rgb(31, 31, 31)";

const heartSvg = (full: boolean) =>
  `<svg viewBox="0 0 32 32" width="32" height="32" style="color: ${full ? RED : BLACK}"><path fill="currentColor" d="M21,5.5 C24.87,5.5 28,8.63 28,12.5 C28,18.27 24.3,23.15 17.22,27.11 C16.46,27.53 15.54,27.53 14.78,27.11 C7.7,23.15 4,18.27 4,12.5 C4,8.63 7.13,5.5 11,5.5 C12.83,5.5 14.62,6.41 16,7.83 C17.38,6.41 19.17,5.5 21,5.5 Z"></path></svg>`;

/** A work in the feed, in the markup of pixiv's thumbnails: bookmarked (the bookmark's id), or not. */
export function feedItem(
  work: PixivWork,
  {
    bookmark = null as string | null,
    signedIn = true,
    lang = "en",
    escape = (text: string) => text,
  } = {},
): string {
  // pixiv's Japanese pages are under no language.
  const under = lang === "en" ? "/en" : "";
  const count = work.images?.length ?? 1;
  const badge =
    count > 1 ? `<div class="sc-count"><span>${count}</span></div>` : "<div></div>";
  // Signed out, pixiv's label is on the block around the button, as seen.
  const label = 'data-ga4-label="bookmark_button"';
  const heart = `<div${signedIn ? "" : ` ${label}`}><button type="button"${signedIn ? ` ${label}` : ""} data-work="${work.id}" data-bookmark="${bookmark ?? ""}">${heartSvg(!!bookmark)}</button></div>`;
  return `<li class="sc-item"><div><div class="sc-thumb"><div><a data-gtm-value="${work.id}" data-gtm-user-id="${work.userId}" data-ga4-label="thumbnail_link" href="${under}/artworks/${work.id}"><div><div radius="4"><img src="${pixivThumbnail(work)}" alt=""></div></div>${badge}</a><div class="sc-heart">${heart}</div></div></div></div><div class="sc-title"><a data-ga4-label="title_link" href="${under}/artworks/${work.id}">${escape(work.title)}</a></div><div><a href="${under}/users/${work.userId}">${escape(work.userName)}</a></div></li>`;
}

/** A work in the ranking, in its own markup: no label on the link, the work named on the heart. */
export function rankingItem(work: PixivWork, rank: number, full = false): string {
  const picture = pixivPicture(work).replace("/img-master/", "/c/480x960/img-master/");
  return `<li id="${rank}"><div class="group relative"><a class="relative group w-full" target="_blank" href="/en/artworks/${work.id}"><figure><img src="${picture}" alt=""></figure></a><button type="button" data-ga4-label="bookmark_button" data-ga4-entity-id="illust/${work.id}">${heartSvg(full)}</button></div><a href="/en/artworks/${work.id}"><div class="charcoal-text-ellipsis">${work.title}</div></a></li>`;
}

/** The feed's pager, as pixiv's older one: the previous page first, the next last, and each by its number. */
function pager(path: string, page: number, pages: number): string {
  const link = (to: number, words: string) =>
    to < 1 || to > pages
      ? `<a href="${path}?p=${page}" hidden aria-disabled="true">${words}</a>`
      : `<a href="${path}?p=${to}">${words}</a>`;
  return `<nav class="sc-pager">${link(page - 1, "‹")}${Array.from({ length: pages }, (_, at) => link(at + 1, String(at + 1))).join("")}${link(page + 1, "›")}</nav>`;
}

/** The row of tabs over the feed, as pixiv's code draws it: links in one box. */
const tabs = (lang: string) => {
  const under = lang === "en" ? "/en" : "";
  return `<div class="sc-tabs"><a class="sc-tab" aria-current="true" href="${under}${PIXIV_FEED_PATH}">Users you are following</a><a class="sc-tab" href="${under}/watchlist/manga">Works on Watchlist</a><a class="sc-tab" href="${under}/mypixiv_new_illust.php">My pixiv</a></div>`;
};

/** The feed's page: its works, the pager, and what a page of pixiv's holds (`data`, `script`). */
export function feedPage({
  path = PIXIV_FEED_PATH,
  items,
  page,
  pages,
  lang = "en",
  data,
  script,
}: {
  /** The feed's address, without its page. */
  path?: string;
  items: string;
  page: number;
  pages: number;
  lang?: string;
  /** pixiv's `__NEXT_DATA__`, as a `<script>`. */
  data: string;
  script: string;
}): string {
  return `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="utf-8">
<title>Works by users you're following - pixiv</title>
<style>
  :root { --charcoal-background1: #ffffff; --charcoal-text1: #1f1f1f; --charcoal-text2: #474747; --charcoal-text3: #858585; --charcoal-surface3: rgba(0,0,0,0.04); }
  :root[data-theme='dark'] { --charcoal-background1: #1f1f1f; --charcoal-text1: #f5f5f5; --charcoal-text2: #d6d6d6; --charcoal-surface3: rgba(255,255,255,0.12); }
  body { margin: 0; background: var(--charcoal-background1); color: var(--charcoal-text1); font: 14px/22px sans-serif; }
  main { width: 1224px; margin: 0 auto; padding-top: 36px; }
  .sc-tabs { display: flex; margin-bottom: 24px; }
  .sc-tab { display: flex; align-items: center; height: 46px; padding: 0 24px; box-sizing: border-box; border-top: 4px solid transparent; color: var(--charcoal-text3); font-size: 16px; font-weight: bold; text-decoration: none; }
  .sc-tab[aria-current] { border-top-color: #0096fa; color: var(--charcoal-text1); }
  .sc-list { padding: 40px 0; }
  ul { display: flex; flex-wrap: wrap; margin: -12px; padding: 0; list-style: none; }
  .sc-item { width: 184px; margin: 12px; }
  .sc-thumb { position: relative; width: 184px; height: 184px; }
  .sc-thumb a { display: block; }
  .sc-thumb img { display: block; width: 184px; height: 184px; border-radius: 4px; object-fit: cover; }
  .sc-count { position: absolute; top: 4px; right: 4px; padding: 0 6px; border-radius: 10px; background: rgba(0, 0, 0, 0.32); color: #ffffff; font-size: 10px; font-weight: bold; }
  .sc-heart { position: absolute; right: 0; bottom: 0; }
  .sc-heart button { display: block; height: 32px; padding: 0; border: 0; background: none; cursor: pointer; }
  .sc-title a { color: var(--charcoal-text1); font-weight: bold; text-decoration: none; display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .sc-item a { color: var(--charcoal-text2); text-decoration: none; }
  .sc-pager { display: flex; justify-content: center; gap: 8px; margin-top: 48px; }
  .sc-pager a[hidden] { display: inline; visibility: hidden; }
</style>
</head><body>
<main>${tabs(lang)}<div class="sc-list"><ul>${items}</ul></div>${pager(path, page, pages)}</main>
${data}
${script}
</body></html>`;
}

/** How the page's script behaves. */
export type PixivListBehaviour = {
  /** How long pixiv takes to draw the next page of a list, in ms; null where it never does. */
  pageAfter?: number | null;
};

/**
 * What pixiv's code does on a list's page: the hearts, and the pager, which
 * goes from page to page without a load, as the browser's Back does then.
 * Gives back what stops it, a page it is drawing among it: a test that ends
 * takes the page, and what it is drawn with, away.
 */
export function pixivListScript(
  document: Document,
  { pageAfter = 100 }: PixivListBehaviour = {},
): () => void {
  const token = (): string => {
    const data = JSON.parse(
      document.getElementById("__NEXT_DATA__")?.textContent ?? "{}",
    ) as { props: { pageProps: { serverSerializedPreloadedState: string } } };
    const { api } = JSON.parse(data.props.pageProps.serverSerializedPreloadedState) as {
      api: { token: string };
    };
    return api.token;
  };
  const list = () => document.querySelector(".sc-list");
  let stopped = false;

  /** The list of the address, drawn in place of the one there. */
  const draw = async (href: string) => {
    if (pageAfter === null) return;
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const loaded = fetch(href, { credentials: "same-origin" }).then((answer) =>
      answer.text(),
    );
    await wait(pageAfter / 2);
    if (stopped) return;
    list()?.replaceChildren();
    const html = await loaded;
    if (stopped) return;
    const page = new DOMParser().parseFromString(html, "text/html");
    await wait(pageAfter / 2);
    if (stopped) return;
    const next = page.querySelector(".sc-list ul");
    const pager = page.querySelector(".sc-pager");
    if (next) list()?.replaceChildren(document.importNode(next, true));
    if (pager)
      document
        .querySelector(".sc-pager")
        ?.replaceWith(document.importNode(pager, true));
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    const heart = target?.closest("button[data-work]");
    if (heart instanceof HTMLButtonElement && !heart.disabled) {
      const bookmark = heart.dataset.bookmark;
      heart.disabled = true;
      void fetch(`/ajax/illusts/bookmarks/${bookmark ? "delete" : "add"}`, {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": bookmark
            ? "application/x-www-form-urlencoded; charset=utf-8"
            : "application/json; charset=utf-8",
          "x-csrf-token": token(),
        },
        body: bookmark
          ? new URLSearchParams({ bookmark_id: bookmark }).toString()
          : JSON.stringify({
              illust_id: heart.dataset.work,
              restrict: 0,
              comment: "",
              tags: [],
            }),
      })
        .then(
          (answer) =>
            answer.json() as Promise<{
              error?: boolean;
              body?: { last_bookmark_id?: string };
            }>,
        )
        .then((answer) => {
          heart.disabled = false;
          if (answer.error !== false) return;
          heart.dataset.bookmark = bookmark
            ? ""
            : (answer.body?.last_bookmark_id ?? "");
          const svg = heart.querySelector("svg");
          if (svg) svg.style.color = bookmark ? "rgb(31, 31, 31)" : "rgb(255, 64, 96)";
        });
      return;
    }
    const link = target?.closest("nav.sc-pager a");
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute("href") ?? "";
    document.defaultView?.history.pushState(null, "", href);
    void draw(href);
  };
  const onBack = () => void draw(document.location.href);
  document.addEventListener("click", onClick);
  document.defaultView?.addEventListener("popstate", onBack);
  return () => {
    stopped = true;
    document.removeEventListener("click", onClick);
    document.defaultView?.removeEventListener("popstate", onBack);
  };
}
