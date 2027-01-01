// The marks before the galleries' titles (#105): in the list, in each of its
// five views, and beside the title on a gallery's own page. A mark says in
// words what is known of the gallery here: that its torrent was sent, and
// when. It changes nothing else of the row.
import { ArrowDownToLine, type IconNode } from "lucide";
import { h } from "@/page/h";
import { type Sent, SENT } from "../sent";
import { createFitter } from "./fit-marks";
import { icon } from "./parts";

/** A gallery's mark, as it is drawn. */
export type Mark = {
  /** What it says of the gallery, which its colour goes by. */
  kind: "sent";
  words: string;
  /** What more there is to say, as its tip. */
  tip: string;
};

const ICONS: Record<Mark["kind"], IconNode> = { sent: ArrowDownToLine };

/** A title on the page, and the gallery it is of. */
type Place = {
  gid: string;
  title: HTMLElement;
  /** What the mark is put before: the title, or the link it is in, as a mark is none of the link's. */
  before: HTMLElement;
};

/** The number of the gallery that an address is of: `/g/<gid>/<token>/`. */
const galleryIn = (path: string): string | undefined =>
  /^\/g\/(\d{1,10})\/[0-9a-f]{10}(?:\/|$)/.exec(path)?.[1];

/** Every title of the page's list, or a gallery's own on its page. */
function findPlaces(): Place[] {
  const places: Place[] = [];
  for (const title of document.querySelectorAll<HTMLElement>(".itg .glink")) {
    const link = title.closest("a");
    const gid = link && galleryIn(link.pathname);
    if (gid) places.push({ gid, title, before: link });
  }
  const title = document.getElementById("gn");
  const gid = galleryIn(location.pathname);
  if (title && gid) places.push({ gid, title, before: title });
  return places;
}

/**
 * Mark the galleries of the page, now and as what is known of them changes,
 * here or in another tab; false where the page has none.
 */
export function installMarks(): boolean {
  const places = findPlaces();
  if (!places.length) return false;
  const gids = new Set(places.map(({ gid }) => gid));
  const sent = new Map<string, Sent>();
  const draw = drawMarks(places);
  const redraw = () =>
    draw((gid) => {
      const entry = sent.get(gid);
      return entry ? sentMark(entry, new Date()) : null;
    });

  /** How often a change was heard of: what was read before one is read again. */
  let changes = 0;
  const read = async (): Promise<void> => {
    const before = changes;
    const kept = await SENT.get(gids);
    if (changes !== before) return read();
    sent.clear();
    for (const [gid, entry] of kept) sent.set(gid, entry);
    redraw();
  };
  SENT.watch((changed) => {
    changes++;
    for (const [gid, entry] of changed) {
      if (!gids.has(gid)) continue;
      if (entry) sent.set(gid, entry);
      else sent.delete(gid);
    }
    redraw();
  });
  read().catch(() => undefined);
  // One that the browser kept and shows again, as "Back" does, heard of no
  // change meanwhile.
  window.addEventListener("pageshow", ({ persisted }) => {
    if (persisted) read().catch(() => undefined);
  });
  return true;
}

/** What draws the page's marks: each gallery's as `markOf` says, where it is another than is drawn. */
function drawMarks(places: readonly Place[]) {
  const fit = createFitter();
  const drawn = new Map<Place, { says: string; element: HTMLElement }>();
  return (markOf: (gid: string) => Mark | null): void => {
    for (const place of places) {
      const mark = markOf(place.gid);
      const before = drawn.get(place);
      const says = mark ? JSON.stringify(mark) : "";
      if (says === (before?.says ?? "")) continue;
      if (before) {
        before.element.remove();
        fit.remove(place.title);
        drawn.delete(place);
      }
      if (!mark) continue;
      const element = h(
        "span",
        { class: `nexh-mark nexh-mark-${mark.kind}`, title: mark.tip },
        [icon(ICONS[mark.kind]), mark.words],
      );
      place.before.before(element);
      // A row of the list keeps its height; a gallery's own title is never cut.
      fit.add(place.title, element, { keepHeight: place.before !== place.title });
      drawn.set(place, { says, element });
    }
    fit.fitNew();
  };
}

const two = (value: number) => String(value).padStart(2, "0");

/** A day as the site writes one: "2026-12-31". */
export const dayOf = (date: Date): string =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

/** How many days of the calendar `then` is before `now`. */
function daysBefore(then: Date, now: Date): number {
  const noon = (date: Date) =>
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((noon(now) - noon(then)) / 86_400_000);
}

/** The mark of a gallery that was sent: "Sent today", "Sent 3 days ago", and past a week the day. */
export function sentMark({ at }: Sent, now: Date): Mark {
  const then = new Date(at);
  const days = daysBefore(then, now);
  const when =
    days <= 0
      ? "today"
      : days === 1
        ? "yesterday"
        : days < 7
          ? `${days} days ago`
          : `on ${dayOf(then)}`;
  return {
    kind: "sent",
    words: `Sent ${when}`,
    tip: `Sent to Transmission on ${dayOf(then)} at ${two(then.getHours())}:${two(then.getMinutes())}`,
  };
}
