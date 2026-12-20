// Media Toolkit's `src/frontend/src/lib/arrangement.ts`, but for the app's own
// lists (its Dashboard's cards, its sidebar's entries, and what its Settings
// page hands the Dashboard): the rest is the app's, as `arrange.tsx` is, with
// the checks the extension's types ask for where an index may be past the end
// (`noUncheckedIndexedAccess`).
/**
 * What the owner arranges himself (#752): the Dashboard's cards and the
 * sidebar's entries, their order and which of them are shown.
 *
 * What is kept of either is a list of ids, each with whether it is hidden,
 * as a preference of the browser (`dashboardCards` and `sidebarEntries` of
 * `lib/prefs.ts`). It is read back by one rule (`readArrangement`) against
 * the ids the page knows, in their default order: an id the page no longer
 * knows is passed over, and one it knows that the list does not have (a
 * card added in a later version) is shown where the default order puts it.
 *
 * Where a card or an entry is let go of while it is dragged is worked out
 * here as well (`landingAt`), from the boxes of the items as they are laid
 * out and the point: a pure function, whatever draws the items.
 */

/** One item of an arrangement: its id, and whether it is hidden. */
export interface Placed<Id extends string = string> {
  id: Id;
  hidden: boolean;
}

/** The items in their order. */
export type Arrangement<Id extends string = string> = readonly Placed<Id>[];

/** The ids of a list of items, in their order. */
export const idsOf = <Id extends string>(items: readonly { id: Id }[]): Id[] =>
  items.map((item) => item.id);

/** What each id of a list of items is called. */
export function labelsOf<Id extends string>(
  items: readonly { id: Id; label: string }[],
): Record<Id, string> {
  return Object.fromEntries(items.map((item) => [item.id, item.label])) as Record<
    Id,
    string
  >;
}

/** How an arrangement starts: every id in its default order, shown. */
export function arrangedByDefault<Id extends string>(
  known: readonly Id[],
): Placed<Id>[] {
  return known.map((id) => ({ id, hidden: false }));
}

/**
 * What was kept, read back against the ids the page knows, in their default
 * order. Whatever is no list is the default. Of the list, an entry that is
 * no id the page knows (taken out in a later version, or no id at all) is
 * passed over, and so is an id after its first time; an id the page knows
 * that the list lacks is shown where the default order puts it: right after
 * the id it follows by default, or first where it follows none.
 */
export function readArrangement<Id extends string>(
  kept: unknown,
  known: readonly Id[],
): Placed<Id>[] {
  if (!Array.isArray(kept)) return arrangedByDefault(known);
  const knows = new Set<string>(known);
  const read: Placed<Id>[] = [];
  const had = new Set<string>();
  for (const entry of kept) {
    if (typeof entry !== "object" || entry === null) continue;
    const { id, hidden } = entry as { id?: unknown; hidden?: unknown };
    if (typeof id !== "string" || !knows.has(id) || had.has(id)) continue;
    had.add(id);
    read.push({ id: id as Id, hidden: hidden === true });
  }
  known.forEach((id, at) => {
    if (had.has(id)) return;
    const before = at === 0 ? -1 : read.findIndex((item) => item.id === known[at - 1]);
    read.splice(before + 1, 0, { id, hidden: false });
    had.add(id);
  });
  return read;
}

/** True where two arrangements are the same order with the same hidden. */
export function sameArrangement(a: Arrangement, b: Arrangement): boolean {
  return (
    a.length === b.length &&
    a.every((item, at) => item.id === b[at]?.id && item.hidden === b[at]?.hidden)
  );
}

/** The arrangement with one item at another place among them all. */
export function moved<Id extends string>(
  list: Arrangement<Id>,
  id: Id,
  to: number,
): Placed<Id>[] {
  const from = list.findIndex((item) => item.id === id);
  const item = list[from];
  if (!item) return [...list];
  const rest = list.filter((other) => other.id !== id);
  const place = Math.max(0, Math.min(rest.length, to));
  rest.splice(place, 0, item);
  return rest;
}

/** The arrangement with one item hidden or shown. */
export function withHidden<Id extends string>(
  list: Arrangement<Id>,
  id: Id,
  hidden: boolean,
): Placed<Id>[] {
  return list.map((item) => (item.id === id ? { ...item, hidden } : item));
}

/** The ids that are hidden, in their order. */
export const hiddenOf = <Id extends string>(list: Arrangement<Id>): Id[] =>
  list.filter((item) => item.hidden).map((item) => item.id);

// --- where a dragged item lands ------------------------------------------------

/** An item's box as it is laid out, in one frame of reference for all. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Where an item that is let go of at a point lands. */
export interface Landing {
  /** Its place among them all once it is there; its own place for no move. */
  place: number;
  /** The item beside whose box it lands, for where to draw the line. */
  beside: number;
  /** Whether it lands after that item, or before it. */
  after: boolean;
  /**
   * Whether that item's row has others beside it, so that it lands to the
   * left or the right of it; otherwise it lands above or below it.
   */
  inRow: boolean;
}

/** How far a point is from a box: none inside it. */
function distance(box: Box, point: Point): number {
  const dx = Math.max(box.left - point.x, 0, point.x - box.right);
  const dy = Math.max(box.top - point.y, 0, point.y - box.bottom);
  return Math.hypot(dx, dy);
}

/**
 * Where the item at `from` lands when it is let go of at `point`, given the
 * boxes of all the items in their order as they are laid out (its own among
 * them, at its place): a column (the sidebar) or a grid of rows (the
 * Dashboard's cards, of one to three columns, some cards two wide).
 *
 * The point falls on the box it is in, or the nearest; on its own box it is
 * no move. Of a box that has others beside it in its row, the left half is
 * before it and the right half after it, in the order a row is read; of a
 * box alone in its row, the upper half is before it and the lower half after
 * it.
 */
export function landingAt(boxes: readonly Box[], from: number, point: Point): Landing {
  let beside = -1;
  let nearest = Number.POSITIVE_INFINITY;
  boxes.forEach((box, at) => {
    const far = distance(box, point);
    if (far < nearest) {
      nearest = far;
      beside = at;
    }
  });
  const box = boxes[beside];
  if (!box || beside === from) {
    return { place: from, beside: from, after: false, inRow: false };
  }
  const inRow = boxes.some(
    (other, at) => at !== beside && other.top < box.bottom && other.bottom > box.top,
  );
  const after = inRow
    ? point.x > (box.left + box.right) / 2
    : point.y > (box.top + box.bottom) / 2;
  const before = after ? beside + 1 : beside;
  const place = before > from ? before - 1 : before;
  return {
    place: Math.max(0, Math.min(boxes.length - 1, place)),
    beside,
    after,
    inRow,
  };
}
