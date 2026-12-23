// The badge of a source's site in the preview's bar (#81), right before the
// share button and shown wherever it is, for a source on Twitter or on
// pixiv; a source elsewhere has none. It names the site in the bar's small
// type, as lucide has no icon of either. On Twitter it shows what Twitter
// nHanced saw of the post in this browser (`seen.ts`): the like and the
// retweet, each lit where it was seen so and dim where not, in Twitter's
// own colours. pixiv's names the site alone: what the owner did there comes
// beside the name with Pixiv nHanced (#80).
//
// What it shows is said in words too, as its name and its tip: "On
// Twitter: seen liked and retweeted, 2 hours ago". It says "seen", never
// "not liked": a post liked on the phone and never seen here is not seen.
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
 * What the badge says of a source: its site, and on Twitter what was seen
 * of the post and when (`undefined` while it is read). Null for a source
 * elsewhere, which has no badge.
 */
export function badgeWords(
  kind: SourceKind,
  seen: Seen | null | undefined,
  now: number,
): string | null {
  if (kind.kind === "other") return null;
  const site = `On ${SITE_NAMES[kind.kind]}`;
  if (kind.kind === "pixiv" || seen === undefined) return site;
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
  /** Show the badge for a source, with what was seen of it on Twitter. */
  render(kind: SourceKind, seen: Seen | null | undefined): void;
};

export function createSourceBadge({
  now = Date.now,
}: { now?: () => number } = {}): SourceBadge {
  const name = h("span", { class: "dbx-lb-site-name" });
  /** A mark of what was seen: lit where it was seen so. */
  const mark = (node: IconNode, what: string) =>
    h("span", { class: `dbx-lb-site-mark dbx-lb-site-${what}` }, icon(node));
  const liked = mark(Heart, "liked");
  const retweeted = mark(Repeat2, "retweeted");
  const element = h("span", { class: "dbx-lb-site", role: "img", hidden: true }, [
    name,
    liked,
    retweeted,
  ]);

  function render(kind: SourceKind, seen: Seen | null | undefined) {
    const words = badgeWords(kind, seen, now());
    element.hidden = words === null;
    if (kind.kind === "other" || words === null) return;
    element.dataset.site = kind.kind === "x" ? "twitter" : kind.kind;
    name.textContent = SITE_NAMES[kind.kind];
    element.setAttribute("aria-label", words);
    element.title = words;
    liked.hidden = retweeted.hidden = kind.kind !== "x";
    liked.classList.toggle("dbx-lit", !!seen?.liked);
    retweeted.classList.toggle("dbx-lit", !!seen?.retweeted);
  }

  return { element, render };
}
