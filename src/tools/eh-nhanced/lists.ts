// The owner's lists of tags, which the query builder offers, and their
// scores: how often each tag was searched. The rules are the user script's:
// an entry is read whatever sign, quotes and `$` it is written with, kept
// once whatever its case, and belongs to a list only where its namespace
// does.
import {
  CONTENT_NAMESPACES,
  type Namespace,
  parseToken,
  type QueryState,
  scoredKeys,
  tagKey,
} from "./query";

/** The lists, in the script's order. */
export const LIST_NAMES = ["artists", "content", "formats", "languages"] as const;

export type ListName = (typeof LIST_NAMES)[number];

/**
 * Each list: what it is called, and the namespace every entry of it has. A
 * content tag carries its own, one of `CONTENT_NAMESPACES`, and is kept with
 * it (`f:stockings`); the others are kept as bare values.
 */
export const LISTS: Record<ListName, { title: string; ns: Namespace | null }> = {
  artists: { title: "Artists", ns: "a" },
  content: { title: "Content", ns: null },
  formats: { title: "Formats", ns: "o" },
  languages: { title: "Languages", ns: "l" },
};

/** An entry of a list. */
export type Entry = {
  ns: Namespace;
  value: string;
  /** What tells it apart, whatever its case (`tagKey`). */
  key: string;
  /** As the list keeps it: the value, or a content tag with its namespace. */
  stored: string;
};

/**
 * `raw` as an entry of the list, its sign, quotes and `$` passed over; null
 * where it does not belong there: an empty value, a wildcard, another
 * namespace than the list's, a content tag without a content namespace.
 */
export function normalizeEntry(list: ListName, raw: string): Entry | null {
  const { ns: own } = LISTS[list];
  const token = parseToken(raw.trim().replace(/^[-~]/, ""));
  if (!token.value || token.wildcard) return null;
  let ns: Namespace;
  if (own) {
    if (token.ns && token.ns !== own) return null;
    ns = own;
  } else {
    if (!token.ns || !CONTENT_NAMESPACES.has(token.ns)) return null;
    ns = token.ns;
  }
  return {
    ns,
    value: token.value,
    key: tagKey(ns, token.value),
    stored: own ? token.value : `${ns}:${token.value}`,
  };
}

/** The entries of what a list keeps: each that belongs there, once, in the kept order. */
export function entriesOf(list: ListName, kept: readonly unknown[]): Entry[] {
  const seen = new Set<string>();
  const entries: Entry[] = [];
  for (const raw of kept) {
    if (typeof raw !== "string") continue;
    const entry = normalizeEntry(list, raw);
    if (!entry || seen.has(entry.key)) continue;
    seen.add(entry.key);
    entries.push(entry);
  }
  return entries;
}

/** What a list keeps, read by the script's rule: its entries as kept, each once. */
export function readList(list: ListName, value: unknown = []): string[] {
  return entriesOf(list, Array.isArray(value) ? value : []).map(
    (entry) => entry.stored,
  );
}

/**
 * The list with `items` added at its end where it lacks them, each read by
 * the list's rule, and how many were added. What does not belong there is
 * passed over.
 */
export function withAdded(
  list: ListName,
  kept: readonly string[],
  items: readonly string[],
): { list: string[]; added: number } {
  const entries = entriesOf(list, kept);
  const seen = new Set(entries.map((entry) => entry.key));
  let added = 0;
  for (const item of items) {
    const entry = normalizeEntry(list, item);
    if (!entry || seen.has(entry.key)) continue;
    seen.add(entry.key);
    entries.push(entry);
    added++;
  }
  return { list: entries.map((entry) => entry.stored), added };
}

/** The list without the entry of `key`. */
export function without(
  list: ListName,
  kept: readonly string[],
  key: string,
): string[] {
  return entriesOf(list, kept)
    .filter((entry) => entry.key !== key)
    .map((entry) => entry.stored);
}

/**
 * Of what is typed into a list's field, the entries, separated by commas;
 * null where one of them does not belong there, so that nothing of it is
 * taken.
 */
export function typedEntries(list: ListName, typed: string): string[] | null {
  const raws = typed
    .split(",")
    .map((raw) => raw.trim())
    .filter(Boolean);
  return raws.every((raw) => normalizeEntry(list, raw)) ? raws : null;
}

/** Why what was typed into a list's field was refused: the script's words. */
export function refusalOf(list: ListName): string {
  const { ns } = LISTS[list];
  return ns
    ? `Expected plain values or ${ns}:value.`
    : "Expected namespaced tags like f:stockings.";
}

/** The namespaces of a list's entries, whose scores are its. */
export function listNamespaces(list: ListName): ReadonlySet<Namespace> {
  const { ns } = LISTS[list];
  return ns ? new Set([ns]) : CONTENT_NAMESPACES;
}

/** Whether a list's entries have scores: every list's but the artists'. */
export const isScored = (list: ListName) => list !== "artists";

/** How often each tag was searched, by its key. */
export type Scores = Record<string, number>;

/** How often the tag of `key` was searched. */
export const scoreOf = (scores: Scores, key: string) =>
  Object.hasOwn(scores, key) ? (scores[key] ?? 0) : 0;

/**
 * The scores, read by the script's rule for them: a key with a namespace,
 * in lower case, and a count of one or more; two keys of one tag take the
 * larger count.
 */
export function readScores(value: unknown = {}): Scores {
  const scores: Scores = {};
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return scores;
  for (const [name, count] of Object.entries(value)) {
    const whole = Math.floor(Number(count));
    if (!(whole > 0) || !name.includes(":")) continue;
    const key = name.toLowerCase();
    scores[key] = Math.max(scoreOf(scores, key), whole);
  }
  return scores;
}

/** The scores once a search was made: each of its content tags, formats and languages one more. */
export function counted(scores: Scores, state: QueryState): Scores {
  const next = { ...scores };
  for (const key of scoredKeys(state)) next[key] = scoreOf(next, key) + 1;
  return next;
}

/** The scores without those of the tags of `namespaces`. */
export function resetIn(scores: Scores, namespaces: ReadonlySet<Namespace>): Scores {
  return Object.fromEntries(
    Object.entries(scores).filter(
      ([key]) => !namespaces.has(key.slice(0, key.indexOf(":")) as Namespace),
    ),
  );
}

/** The scores of `imported` added to those kept, each tag's the larger, as the script's import does. */
export function mergedScores(kept: Scores, imported: Scores): Scores {
  const next = { ...kept };
  for (const [key, count] of Object.entries(imported))
    next[key] = Math.max(scoreOf(next, key), count);
  return next;
}

/** The order a list is shown in: by namespace, then by value, as the script's settings show it. */
export const byNsThenValue = (a: Entry, b: Entry) =>
  a.ns.localeCompare(b.ns) || a.value.localeCompare(b.value);

/** Whether an entry is one a filter typed finds: in its tag, whatever the case. */
export const matches = (entry: Entry, filter: string) =>
  `${entry.ns}:${entry.value}`.toLowerCase().includes(filter.trim().toLowerCase());
