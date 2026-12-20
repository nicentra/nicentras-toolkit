// What the options page arranges by hand: the filter bar's controls and the
// saved searches.

/**
 * `items` with the listed item at `from` (its place among those listed) at
 * the place `to` among them. An item that is not listed goes along with the
 * listed item before it, so that it keeps its place beside it; one before
 * every listed item stays first.
 */
export function movedAmong<T>(
  items: readonly T[],
  listed: (item: T) => boolean,
  from: number,
  to: number,
): T[] {
  const first: T[] = [];
  const groups: T[][] = [];
  for (const item of items) {
    if (listed(item)) groups.push([item]);
    else (groups.at(-1) ?? first).push(item);
  }
  const moving = groups[from];
  if (!moving) return [...items];
  const rest = groups.filter((_, at) => at !== from);
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, moving);
  return [...first, ...rest.flat()];
}

/** An item of a list with the key React and the arranging know it by. */
export type Keyed<T> = { key: string; item: T };

let made = 0;

/** A key that no item has had yet. */
export function newKey(): string {
  made += 1;
  return `item-${made}`;
}

/**
 * `list` with keys that stay an item's while it is moved or changed here:
 * each item takes the key of the row of `before` at its place where that row
 * has the same content, else of another row of `before` with the same
 * content, else a new key. So a list that comes back as it was written keeps
 * its rows, and one changed elsewhere is drawn anew where it changed.
 */
export function keyed<T>(before: readonly Keyed<T>[], list: readonly T[]): Keyed<T>[] {
  const same = (row: Keyed<T> | undefined, item: T) =>
    row !== undefined && JSON.stringify(row.item) === JSON.stringify(item);
  const free = new Set(before);
  return list.map((item, at) => {
    const here = before[at];
    const row =
      here && free.has(here) && same(here, item)
        ? here
        : [...free].find((other) => same(other, item));
    if (row) {
      free.delete(row);
      return { key: row.key, item };
    }
    return { key: newKey(), item };
  });
}
