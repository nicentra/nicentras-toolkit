// The badge of a source's site in the preview's bar (#81), for a source on
// Twitter or on pixiv: marks alone, right before the share button, whose
// state they explain (#97). The link beside it names the site. On Twitter
// they are what Twitter nHanced saw of the post in this browser (`seen.ts`):
// the like and the retweet, each lit where it was seen so and dim where not,
// in Twitter's own colours. On pixiv it is whether pixiv says the work is
// bookmarked (Pixiv nHanced's `isBookmarked`): the heart, lit in pixiv's red
// where it is and dim where not. Where that is being asked or could not be
// told, there is no mark, and so no badge, as for a source elsewhere.
//
// What it shows is said in words, as its name and its tip: "On
// Twitter: seen liked and retweeted, 2 hours ago", "On pixiv: bookmarked".
// On Twitter it says "seen", never "not liked": a post liked on the phone
// and never seen here is not seen.
import { Heart, type IconNode, Repeat2 } from "lucide";
import type { Seen } from "../../../twitter-nhanced/seen";
import type { SourceKind } from "../../source";
import { h, icon } from "../h";

/** The sites a badge names, by the kind of source. */
const SITE_NAMES = { x: "Twitter", pixiv: "pixiv" } as const;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How long ago `ms` is, in words: "just now", "1 minute ago", "2 hours ago". */
export function agoWords(ms: number): string {
  const count = (unit: number, name: string) => {
    const n = Math.floor(ms / unit);
    return `${n} ${name}${n === 1 ? "" : "s"} ago`;
  };
  if (ms < MINUTE) return "just now";
  if (ms < HOUR) return count(MINUTE, "minute");
  if (ms < DAY) return count(HOUR, "hour");
  if (ms < 30 * DAY) return count(DAY, "day");
  if (ms < 365 * DAY) return count(30 * DAY, "month");
  return count(365 * DAY, "year");
}

/**
 * What is known of a source on its site: on Twitter what was seen of the
 * post (null where nothing was), on pixiv whether the work is bookmarked
 * (null where that could not be told); undefined while it is read.
 */
export type Known = { seen?: Seen | null; bookmarked?: boolean | null };

/**
 * What the badge says of a source: its site, and on Twitter what was seen
 * of the post and when, on pixiv whether the work is bookmarked. Null where
 * there is no badge: for a source elsewhere, and on pixiv until it is known
 * whether the work is bookmarked.
 */
export function badgeWords(kind: SourceKind, known: Known, now: number): string | null {
  if (kind.kind === "other") return null;
  const site = `On ${SITE_NAMES[kind.kind]}`;
  if (kind.kind === "pixiv") {
    const { bookmarked } = known;
    // A dim heart would say "not bookmarked".
    if (typeof bookmarked !== "boolean") return null;
    return `${site}: ${bookmarked ? "bookmarked" : "not bookmarked"}`;
  }
  const { seen } = known;
  if (seen === undefined) return site;
  if (!seen) return `${site}: not seen liked or retweeted in this browser`;
  const what =
    seen.liked && seen.retweeted
      ? "liked and retweeted"
      : seen.liked
        ? "liked"
        : "retweeted";
  return `${site}: seen ${what}, ${agoWords(now - seen.at)}`;
}

export type SourceBadge = {
  element: HTMLElement;
  /** Show the badge for a source, with what is known of it on its site. */
  render(kind: SourceKind, known: Known): void;
};

export function createSourceBadge({
  now = Date.now,
}: { now?: () => number } = {}): SourceBadge {
  /** A mark of what was seen: lit where it was seen so. */
  const mark = (node: IconNode, what: string) =>
    h("span", { class: `dbx-lb-site-mark dbx-lb-site-${what}` }, icon(node));
  const liked = mark(Heart, "liked");
  const retweeted = mark(Repeat2, "retweeted");
  const bookmarked = mark(Heart, "bookmarked");
  const element = h("span", { class: "dbx-lb-site", role: "img", hidden: true }, [
    liked,
    retweeted,
    bookmarked,
  ]);

  function render(kind: SourceKind, known: Known) {
    const words = badgeWords(kind, known, now());
    element.hidden = words === null;
    if (kind.kind === "other" || words === null) return;
    element.dataset.site = kind.kind === "x" ? "twitter" : kind.kind;
    element.setAttribute("aria-label", words);
    element.title = words;
    liked.hidden = retweeted.hidden = kind.kind !== "x";
    liked.classList.toggle("dbx-lit", !!known.seen?.liked);
    retweeted.classList.toggle("dbx-lit", !!known.seen?.retweeted);
    bookmarked.hidden = kind.kind !== "pixiv";
    bookmarked.classList.toggle("dbx-lit", known.bookmarked === true);
  }

  return { element, render };
}
