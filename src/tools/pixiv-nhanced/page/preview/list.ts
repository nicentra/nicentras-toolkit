// What the preview reads of a page of pixiv's that lists works: the works'
// thumbnails, pixiv's own heart on one, and the pager. pixiv's classes are
// made anew with each of its builds, so nothing here goes by one (seen,
// 2027-01-01, signed out, and read in pixiv's code; #95's brief):
//
// - A thumbnail is a link to a work's page (`/artworks/<id>`, under a
//   language too) that holds its picture, or that pixiv labels
//   `thumbnail_link`: the picture is there only once it is near the window.
//   The feed, an artist's page, a search and the related works label it, the
//   ranking does not. A link with the title alone is labelled `title_link`,
//   or holds no picture. A novel's link goes to `/novel/…`.
// - pixiv's heart stands beside the link, a button labelled
//   `bookmark_button`, or in a block that is; the ranking names the work too
//   (`data-ga4-entity-id="illust/<id>"`). A click on it bookmarks the work
//   or takes the bookmark back. It is red where the work is bookmarked, and
//   disabled while pixiv is busy with it.
// - The pagers differ, and each is a `nav` of links to this page's address
//   with another `p`; the links to where there is no page are
//   `aria-disabled`.
import { workOfPath } from "../../link";

/** pixiv's red of the heart of a bookmarked work, `#ff4060`, as a computed colour. */
const RED = "rgb(255, 64, 96)";

const HEART = '[data-ga4-label="bookmark_button"]';

/** A link's address, or null where it has none that reads. */
function addressOf(link: Element): URL | null {
  const href = link.getAttribute("href");
  if (!href) return null;
  try {
    return new URL(href, document.location.href);
  } catch {
    return null;
  }
}

/** The work a link of pixiv's goes to, or null where it goes elsewhere. */
export function workOf(link: Element): string | null {
  const url = addressOf(link);
  return url?.origin === document.location.origin ? workOfPath(url.pathname) : null;
}

/** Whether a link is a work's thumbnail. */
function isThumbnail(link: Element): boolean {
  const label = link.getAttribute("data-ga4-label");
  if (label === "title_link" || !workOf(link)) return false;
  return label === "thumbnail_link" || !!link.querySelector("img, picture, figure");
}

/** The thumbnail that `element` is in, or null where it is in none. */
export function thumbnailOf(element: Element): HTMLAnchorElement | null {
  const link = element.closest<HTMLAnchorElement>("a[href]");
  return link && isThumbnail(link) ? link : null;
}

/** The thumbnails of the page, in its order: those shown, each work once where two links of it stand together. */
export function thumbnails(): HTMLAnchorElement[] {
  const shown: HTMLAnchorElement[] = [];
  let before: string | null = null;
  for (const link of document.querySelectorAll<HTMLAnchorElement>(
    'a[href*="/artworks/"]',
  )) {
    if (!isThumbnail(link) || !link.getClientRects().length) continue;
    const work = workOf(link);
    if (work !== before) shown.push(link);
    before = work;
  }
  return shown;
}

/**
 * Where the work shown stands in the list as it is now: pixiv adds works to
 * it as the page is scrolled, and draws it anew. It is the same link, else
 * the link of the same work that is nearest to where it stood, else the
 * place where it stood, within the list; −1 in an empty one.
 */
export function placeIn(
  list: readonly HTMLAnchorElement[],
  shown: { link: HTMLAnchorElement; id: string; index: number },
): number {
  const same = list.indexOf(shown.link);
  if (same !== -1 && workOf(shown.link) === shown.id) return same;
  let nearest = -1;
  for (const [at, link] of list.entries()) {
    if (workOf(link) !== shown.id) continue;
    if (nearest === -1 || Math.abs(at - shown.index) < Math.abs(nearest - shown.index))
      nearest = at;
  }
  return nearest !== -1 ? nearest : Math.min(shown.index, list.length - 1);
}

/** The picture a thumbnail shows, once pixiv has put it there. */
export const pictureOf = (link: Element): string =>
  link.querySelector("img")?.currentSrc || link.querySelector("img")?.src || "";

/**
 * How pixiv names a work's thumbnails (seen: 250 pixels square on most
 * pages, with the picture cut by pixiv, `img-master/…_p0_square1200`, or by
 * the artist, `custom-thumb/…_p0_custom1200`; the ranking's, whole,
 * `img-master/…_p0_master1200`; a ugoira's without the `_p0`).
 */
const THUMBNAIL =
  /^(https:\/\/i\.pximg\.net)\/(?:c\/[^/]+\/)?(?:img-master|custom-thumb)\/(img\/(?:[^/]+\/)*(\d+)(?:_p0)?)_(?:square|custom|master)1200\.jpg$/;

/**
 * The address of a work's first picture (`regular`), worked out from its
 * thumbnail's, before pixiv has said it: true of ten works of ten that were
 * looked at, and a guess all the same, to load by and never to show by. Null
 * where the thumbnail has no picture yet, or one of another form.
 */
export function firstPicture(link: Element, id: string): string | null {
  const [, server, file, work] = THUMBNAIL.exec(pictureOf(link)) ?? [];
  return work === id ? `${server}/img-master/${file}_master1200.jpg` : null;
}

/** pixiv's own heart on a work's thumbnail. */
export type Heart = { button: HTMLButtonElement; full: boolean };

/**
 * pixiv's heart on the thumbnail `link` of the work `id`, or null where it
 * has none: the button in the nearest block around the link, as long as that
 * holds no other work's thumbnail.
 */
export function heartOf(link: Element, id: string): Heart | null {
  for (let block = link.parentElement; block; block = block.parentElement) {
    for (const other of block.querySelectorAll('a[href*="/artworks/"]'))
      if (workOf(other) !== id) return null;
    const labelled = block.querySelector(HEART);
    if (!labelled) continue;
    const entity = labelled.getAttribute("data-ga4-entity-id");
    if (entity && !entity.endsWith(`/${id}`)) return null;
    const button = labelled.matches("button")
      ? labelled
      : labelled.querySelector("button");
    if (!(button instanceof HTMLButtonElement)) return null;
    const drawn = button.querySelector("svg") ?? button;
    return { button, full: getComputedStyle(drawn).color === RED };
  }
  return null;
}

/** The language pixiv's page is under, as its links say it: `/en`, or nothing. */
export function languageOf(link: Element): string {
  const path = addressOf(link)?.pathname ?? "";
  return /^(\/[a-z]{2}(?:-[a-z\d]{2,3})?)\/artworks\//.exec(path)?.[1] ?? "";
}

/** A path without its language, as written and as `URL` writes it alike. */
function plain(path: string): string {
  const bare = path.replace(/^\/[a-z]{2}(?:-[a-z\d]{2,3})?(?=\/)/, "");
  const trimmed = bare.replace(/(.)\/$/, "$1");
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}

/** Whether two addresses of pixiv's are the same page, whichever language and page of it. */
export const samePage = (one: { pathname: string }, other: { pathname: string }) =>
  plain(one.pathname) === plain(other.pathname);

/** The page of its list that an address of pixiv's is of: its `p`, or 1. */
export function pageOf(address: { search: string }): number {
  const page = Number(new URLSearchParams(address.search).get("p") ?? 1);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

/** How many of an address's other values are this page's: `mode=r18`, `order=…`. */
function alike(url: URL): number {
  const own = new URLSearchParams(document.location.search);
  let same = 0;
  for (const [name, value] of url.searchParams)
    if (name !== "p") same += own.get(name) === value ? 1 : -1;
  return same;
}

/** pixiv's own link to the page `step` pages on, or null where there is none. */
export function pageLink(step: 1 | -1): HTMLAnchorElement | null {
  const wanted = pageOf(document.location) + step;
  let found: { link: HTMLAnchorElement; alike: number } | null = null;
  for (const link of document.querySelectorAll<HTMLAnchorElement>("nav a[href]")) {
    const url = addressOf(link);
    if (
      url?.origin !== document.location.origin ||
      !samePage(url, document.location) ||
      pageOf(url) !== wanted ||
      link.hidden ||
      link.getAttribute("aria-disabled") === "true"
    )
      continue;
    const as = alike(url);
    if (!found || as > found.alike) found = { link, alike: as };
  }
  return found?.link ?? null;
}

/** The page of its list shown, or null where the list has no pages. */
export const currentPage = (): number | null =>
  new URLSearchParams(document.location.search).has("p") || pageLink(1) || pageLink(-1)
    ? pageOf(document.location)
    : null;
