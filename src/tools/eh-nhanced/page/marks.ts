// The marks before the galleries' titles (#105): in the list, in each of its
// five views, and beside the title on a gallery's own page. A mark says in
// words what is known of the gallery here: that it is in the owner's
// LANraragi, or an earlier version of it, or that its torrent was sent, and
// when. It changes nothing else of the row.
//
// What was sent the page reads itself. Of the library it asks the background
// script, and hears that there is more to ask as the library changes; a
// gallery in it is opened by the background script too, as its address is
// never in the page.
import { ArrowDownToLine, History, type IconNode, Library } from "lucide";
import { h } from "@/page/h";
import type { Named } from "../gdata";
import { type Known, LIBRARY, VERSIONS } from "../library";
import { ask, MOST_GALLERIES } from "../messages";
import { type Sent, SENT } from "../sent";
import { createFitter } from "./fit-marks";
import { icon, say } from "./parts";

/** A gallery's mark, as it is drawn. */
export type Mark = {
  /** What it says of the gallery, which its colour goes by. */
  kind: "have" | "newer" | "sent";
  words: string;
  /** What more there is to say, as its tip. */
  tip: string;
  /** The gallery that a click on it opens in LANraragi, where it is there. */
  opens?: string;
};

const ICONS: Record<Mark["kind"], IconNode> = {
  have: Library,
  newer: History,
  sent: ArrowDownToLine,
};

/** How long the page waits for more changes of the library before it asks again, in ms. */
export const SETTLE = 250;

/** A title on the page, and the gallery it is of. */
type Place = {
  gallery: Named;
  title: HTMLElement;
  /** What the mark is put before: the title, or the link it is in, as a mark is none of the link's. */
  before: HTMLElement;
};

/** The gallery that an address is of: `/g/<gid>/<token>/`. */
function galleryIn(path: string): Named | null {
  const [, gid, token] = /^\/g\/(\d{1,10})\/([0-9a-f]{10})(?:\/|$)/.exec(path) ?? [];
  return gid && token ? { gid, token } : null;
}

/** Every title of the page's list, or a gallery's own on its page. */
function findPlaces(): Place[] {
  const places: Place[] = [];
  for (const title of document.querySelectorAll<HTMLElement>(".itg .glink")) {
    const link = title.closest("a");
    const gallery = link && galleryIn(link.pathname);
    if (gallery) places.push({ gallery, title, before: link });
  }
  const title = document.getElementById("gn");
  const gallery = galleryIn(location.pathname);
  if (title && gallery) places.push({ gallery, title, before: title });
  return places;
}

/**
 * Mark the galleries of the page, now and as what is known of them changes,
 * here or in another tab; false where the page has none.
 */
export function installMarks(): boolean {
  const places = findPlaces();
  if (!places.length) return false;
  const galleries = new Map(places.map(({ gallery }) => [gallery.gid, gallery]));
  const draw = drawMarks(places);
  let sent: ReadonlyMap<string, Sent> = new Map();
  let known: ReadonlyMap<string, Known> = new Map();
  const redraw = () => draw((place) => markOf(place, known, sent));

  // What was sent, and each change of it.
  const readSent = reader(
    () => SENT.get(galleries.keys()),
    (now) => {
      sent = now;
      redraw();
    },
  );
  SENT.watch((changed) => {
    if ([...changed.keys()].some((gid) => galleries.has(gid))) readSent();
  });

  // What the library has, asked again once its changes have settled.
  const askKnown = reader(
    () => askOf([...galleries.values()]),
    (now) => {
      known = now;
      redraw();
    },
  );
  let settling: ReturnType<typeof setTimeout> | undefined;
  const askSoon = () => {
    clearTimeout(settling);
    settling = setTimeout(askKnown, SETTLE);
  };
  LIBRARY.watch(askSoon);
  VERSIONS.watch((changed) => {
    if ([...changed.keys()].some((gid) => galleries.has(gid))) askSoon();
  });

  readSent();
  askKnown();
  // One that the browser kept and shows again, as "Back" does, heard of no
  // change meanwhile.
  window.addEventListener("pageshow", ({ persisted }) => {
    if (!persisted) return;
    readSent();
    askKnown();
  });
  return true;
}

/**
 * What reads with `read` and hands it to `show`: only the last reading's
 * answer counts, as one begun before a change may answer after it.
 */
function reader<T>(read: () => Promise<T>, show: (value: T) => void): () => void {
  let last = 0;
  return () => {
    const mine = ++last;
    read().then(
      (value) => {
        if (mine === last) show(value);
      },
      () => undefined,
    );
  };
}

/** What the background script knows of `galleries`, by their numbers, as many at a time as it takes. */
async function askOf(galleries: readonly Named[]): Promise<Map<string, Known>> {
  const asked: Promise<Known[]>[] = [];
  for (let at = 0; at < galleries.length; at += MOST_GALLERIES)
    asked.push(ask("known", { galleries: galleries.slice(at, at + MOST_GALLERIES) }));
  return new Map((await Promise.all(asked)).flat().map((one) => [one.gid, one]));
}

/** A gallery's one mark, the first that is true: it is there, it is newer than what is there, it was sent. */
function markOf(
  { gallery: { gid }, before, title }: Place,
  known: ReadonlyMap<string, Known>,
  sent: ReadonlyMap<string, Sent>,
): Mark | null {
  const ours = known.get(gid);
  if (ours?.mark === "have")
    return {
      kind: "have",
      words: "In your library",
      tip: "Open it in LANraragi",
      opens: gid,
    };
  if (ours) return newerMark(ours.posted, before === title);
  const entry = sent.get(gid);
  return entry ? sentMark(entry, new Date()) : null;
}

/**
 * The mark of a gallery of which the library has an earlier version, posted
 * at `posted`: on its own page, `atLength`, it says which one.
 */
export function newerMark(posted: number | null, atLength: boolean): Mark {
  const words = "Newer than yours";
  // The day as the site writes it, which is that of UTC.
  const day = posted === null ? null : new Date(posted).toISOString().slice(0, 10);
  const have = day
    ? `you have the version of ${day}`
    : "you have an earlier version of it";
  return {
    kind: "newer",
    words: atLength && day ? `${words}: ${have}` : words,
    tip: `In LANraragi ${have}`,
  };
}

/** What draws the page's marks: each gallery's as `markOf` says, where it is another than is drawn. */
function drawMarks(places: readonly Place[]) {
  const fit = createFitter();
  const drawn = new Map<Place, { says: string; element: HTMLElement }>();
  return (markOf: (place: Place) => Mark | null): void => {
    for (const place of places) {
      const mark = markOf(place);
      const before = drawn.get(place);
      const says = mark ? JSON.stringify(mark) : "";
      if (says === (before?.says ?? "")) continue;
      if (before) {
        before.element.remove();
        fit.remove(place.title);
        drawn.delete(place);
      }
      if (!mark) continue;
      const element = elementOf(mark);
      place.before.before(element);
      // A row of the list keeps its height; a gallery's own title is never cut.
      fit.add(place.title, element, { keepHeight: place.before !== place.title });
      drawn.set(place, { says, element });
    }
    fit.fitNew();
  };
}

/** A mark as it is drawn: one that opens the archive is a button. */
function elementOf({ kind, words, tip, opens }: Mark): HTMLElement {
  const inside = [icon(ICONS[kind]), words];
  const named = { class: `nexh-mark nexh-mark-${kind}`, title: tip };
  if (opens === undefined) return h("span", named, inside);
  const click = (event: MouseEvent) => {
    // The owner's click alone, not one that a script of the page makes.
    if (!event.isTrusted) return;
    ask("openArchive", { gid: opens }).then(
      (why) => {
        if (why) say(why, "error");
      },
      () => say("LANraragi could not be opened.", "error"),
    );
  };
  return h("button", { ...named, type: "button", on: { click } }, inside);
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
