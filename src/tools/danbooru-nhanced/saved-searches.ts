// The rules of the saved searches, as the user script has them: saving one
// from the bar, changing, adding and copying one where they are managed, and
// bringing in the script's own file of them. Each gives back a new list; what keeps it is the
// caller's (`settings.ts`).
import { readSavedSearches, type SavedSearch } from "./settings";

/** A search as it is kept: its name and its query trimmed. */
export const trimmed = ({ name, query }: SavedSearch): SavedSearch => ({
  name: name.trim(),
  query: query.trim(),
});

/** Of a search about to be saved: the name it is kept by, and the search of that name. */
export function savedAs(
  list: readonly SavedSearch[],
  { name, query }: SavedSearch,
): { name: string; existing: SavedSearch | undefined } {
  const kept = name.trim() || query.trim();
  return { name: kept, existing: list.find((search) => search.name === kept) };
}

/**
 * The list with a search saved: by its name, or by its query where it is
 * given none. A search of that name takes the new query in its place; any
 * other is added at the end. A search without a query is not saved.
 */
export function saveSearch(list: readonly SavedSearch[], search: SavedSearch) {
  const query = search.query.trim();
  if (!query) return { list: [...list], name: "", overwrote: false };
  const { name, existing } = savedAs(list, search);
  return {
    list: existing
      ? list.map((other) => (other === existing ? { name, query } : other))
      : [...list, { name, query }],
    name,
    overwrote: !!existing,
  };
}

/**
 * The names of the saved searches to offer while a name is typed: those
 * that hold what is typed, but not what is typed itself, in the order of
 * the alphabet, twelve at most.
 */
export function nameSuggestions(list: readonly SavedSearch[], typed: string): string[] {
  const name = typed.trim();
  const term = name.toLowerCase();
  return [...new Set(list.map((search) => search.name.trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
    .filter((n) => n !== name && (!term || n.toLowerCase().includes(term)))
    .slice(0, 12);
}

/**
 * Why a search can not be changed to `edited` where it stands in the list,
 * or null where it can: its query must not be empty, and its name is used
 * once (an empty name is none: the search is called by its query).
 */
export function refusalOf(
  list: readonly SavedSearch[],
  at: number,
  edited: SavedSearch,
): string | null {
  if (!edited.query.trim()) return "The query can't be empty.";
  const name = edited.name.trim();
  if (name && list.some((search, other) => other !== at && search.name.trim() === name))
    return "Another saved search has this name.";
  return null;
}

/** The list with the search at `at` changed, its name and query trimmed. */
export function edited(
  list: readonly SavedSearch[],
  at: number,
  search: SavedSearch,
): SavedSearch[] {
  return list.map((other, place) => (place === at ? trimmed(search) : other));
}

/**
 * The name the script gives a copy of `search`: what the search is called,
 * then " - COPY", or " - COPY 2", " - COPY 3" and so on where a search of the
 * list has that name already.
 */
export function copyName(list: readonly SavedSearch[], search: SavedSearch): string {
  const base = search.name.trim() || search.query.trim();
  const names = new Set(list.map((other) => other.name.trim()).filter(Boolean));
  let name = `${base} - COPY`;
  for (let n = 2; names.has(name); n += 1) name = `${base} - COPY ${n}`;
  return name;
}

/** The list with a copy of the search at `at` right below it, named by `copyName`. */
export function duplicated(list: readonly SavedSearch[], at: number): SavedSearch[] {
  const search = list[at];
  if (!search) return [...list];
  const copy = { name: copyName(list, search), query: search.query };
  return [...list.slice(0, at + 1), copy, ...list.slice(at + 1)];
}

/**
 * The list with the searches of an import merged into it: a search whose
 * name the list has gives it its query, and any other is added at the end.
 */
export function merged(
  list: readonly SavedSearch[],
  imported: readonly SavedSearch[],
): SavedSearch[] {
  const result = list.map((search) => ({ ...search }));
  for (const search of imported) {
    const existing = search.name && result.find((other) => other.name === search.name);
    if (existing) existing.query = search.query;
    else result.push({ ...search });
  }
  return result;
}

/** What the script's export of the saved searches is named when it is saved. */
export const SEARCH_FILE_NAME = "danbooru_saved_searches.json";

/** The script's file of saved searches: a JSON list of `{ name, query }`. */
export const searchFile = (list: readonly SavedSearch[]): string =>
  JSON.stringify(
    list.map(({ name, query }) => ({ name, query })),
    null,
    2,
  );

/**
 * The saved searches of the script's file, read as the script reads it: a
 * list of objects, each with a query that is text and a name that is text or
 * none. Null where the file is anything else, as the script refused it whole.
 */
export function readSearchFile(data: unknown): SavedSearch[] | null {
  const valid =
    Array.isArray(data) &&
    data.every(
      (item: unknown) =>
        typeof item === "object" &&
        item !== null &&
        "query" in item &&
        typeof item.query === "string" &&
        (!("name" in item) || item.name === undefined || typeof item.name === "string"),
    );
  return valid ? readSavedSearches(data) : null;
}
