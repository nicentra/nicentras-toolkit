// What the options page arranges by hand: the filter bar's controls and the
// saved searches.

/**
 * `items` with the item at `from` at the place `to`, the others keeping
 * their order; a place past either end is that end, and an item that is not
 * there moves nothing.
 */
export function movedTo<T>(items: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= items.length) return [...items];
  const rest = items.filter((_, at) => at !== from);
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, items[from] as T);
  return rest;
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
