// What the tool reads of pixiv's feed of followed artists (#108), in one
// place, so that a page that turns out otherwise is put right here. The feed
// is signed in only, and nobody has seen its markup. This is read in pixiv's
// code of 2027-01-01 (`spa.followLatest`, and the modules it draws with):
//
// - The feed of illustrations and manga is `/bookmark_new_illust.php`, and
//   its R-18 one `/bookmark_new_illust_r18.php`, each with its page (`p`), a
//   folder of artists (`tag`) and, the first one, `mode=safe`; and under a
//   language, as every page of pixiv's.
// - The list is a `<ul>` with wrapping flex, whose `<li>` are the works, in
//   pixiv's order and keyed by the work's number: 184 pixels wide, with 12 of
//   margin on each side, so 24 between two works and between two rows, six in
//   a row or five in a narrower window. Nothing cuts off what is drawn beyond
//   an `<li>`. There is room for 12 rows, so for 60 or 72 works. Works by
//   artists one muted are left out. A page's list takes the place of the one
//   before it, without a load.
// - It has no heading. What stands over it is a row of tabs, links that are
//   all in one flex box: "Users you are following" (the feed), "Works on
//   Watchlist" and "My pixiv". The same row stays as one goes to the two
//   others. Below it are the tabs of the kinds of work, the modes, and the
//   folders.
// - pixiv's dark theme is `data-theme="dark"` on `<html>`, or the system's
//   where it has no `data-theme`; the colours are its `--charcoal-…`.
import { thumbnails, workOf } from "../preview/list";

const FEED = /^(?:\/[a-z]{2}(?:-[a-z\d]{2,3})?)?(\/bookmark_new_illust(?:_r18)?\.php)$/;

/**
 * Which feed an address is of, whatever the language and the page, as a
 * name: R-18's own, a folder's, each mode's. Null where it is of none.
 */
export function feedOf(address: { pathname: string; search: string }): string | null {
  const path = FEED.exec(address.pathname)?.[1];
  if (!path) return null;
  const values = new URLSearchParams(address.search);
  values.delete("p");
  values.sort();
  return `${path}?${values.toString()}`;
}

/** A work the feed lists: its thumbnail, and the block that is all of it. */
export type Listed = { id: string; link: HTMLAnchorElement; block: HTMLElement };

/**
 * The block of a work: its `<li>`; or, where pixiv should draw the list
 * otherwise, the largest one around its thumbnail that holds no other work.
 */
function blockOf(link: HTMLElement, id: string): HTMLElement {
  let block = link;
  for (let up = link.parentElement; up; up = up.parentElement) {
    for (const other of up.querySelectorAll('a[href*="/artworks/"]'))
      if (workOf(other) !== id) return block;
    block = up;
    if (up.tagName === "LI") return up;
  }
  return link;
}

/** The works the feed lists now, in its order. */
export const listed = (): Listed[] =>
  thumbnails().flatMap((link) => {
    const id = workOf(link);
    return id ? [{ id, link, block: blockOf(link, id) }] : [];
  });

/**
 * The row of tabs over the feed: the box that holds both the link to the feed
 * and the one to My pixiv's. pixiv's menu has both too, each in a box of its
 * own.
 */
export function tabsOf(): Element | null {
  for (const link of document.querySelectorAll('a[href*="/mypixiv_new_illust.php"]')) {
    const row = link.parentElement;
    if (row?.querySelector(':scope > a[href*="/bookmark_new_illust.php"]')) return row;
  }
  return null;
}
