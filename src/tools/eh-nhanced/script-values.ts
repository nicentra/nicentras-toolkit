// What the user script kept, brought over once, and the script's own file of
// it written again. Two forms are read: what Tampermonkey shows in the
// script's Storage tab (each value under the script's key, `nexh_artists`,
// written as JSON in a string, as the script kept it), and the file of the
// script's own Export (`version: 1`). Nobody has seen the first form on the
// owner's machine, so it is read tolerantly, as Danbooru nHanced's is: the
// object of the values, or an object that holds it under `data`, each value
// as it is or written as JSON. Whatever is found is taken as the script's
// `importSettings` takes it: merged into what is kept or in its place.
import {
  LIST_NAMES,
  type ListName,
  mergedScores,
  readList,
  readScores,
  type Scores,
  withAdded,
} from "./lists";
import {
  type Options,
  OPTION_DEFAULTS,
  type Settings,
  type Transmission,
} from "./settings";

/** What was found of the script's values, each read by its rule. */
export type Found = {
  /** Each list it has, as its rule reads it. */
  lists: Partial<Record<ListName, string[]>>;
  /** The scores, where it has them. */
  counts: Scores | null;
  /** The options it has, each of its default's type; `{}` where it has options and none of them. */
  options: Partial<Options> | null;
  /** Transmission's settings it has: the password only from Tampermonkey's values, never from a file. */
  transmission: Partial<Transmission> | null;
};

/** What reading gives: what was found, or why nothing was. */
export type Read = { found: Found } | { refusal: string };

/** What becomes of the lists and the scores of an import: merged into those kept, or in their place. */
export type How = "merge" | "replace";

/** Where Tampermonkey keeps each value of the script. */
const SCRIPT_KEYS = {
  artists: "nexh_artists",
  content: "nexh_content_tags",
  formats: "nexh_formats",
  languages: "nexh_languages",
  counts: "nexh_tag_counts",
  options: "nexh_options",
  transmission: "nexh_transmission",
} as const;

/** What the script's export holds besides its version, by its names. */
const EXPORT_KEYS = [...LIST_NAMES, "counts", "options", "transmission"] as const;

/** What of Transmission's settings the script's export holds and its import takes. */
const FILED_TRANSMISSION = ["url", "username", "downloadDir"] as const;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A value as the script kept it in Tampermonkey: JSON in a string, or as it is. */
function unwrapped(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

const hasAny = (value: Record<string, unknown>, keys: readonly string[]) =>
  keys.some((key) => Object.hasOwn(value, key));

const TAMPERMONKEY_KEYS = Object.values(SCRIPT_KEYS);

/** The options found, each of its default's type, as the script's import takes them. */
function optionsIn(value: Record<string, unknown>): Partial<Options> {
  const options: Partial<Options> = {};
  for (const [name, fallback] of Object.entries(OPTION_DEFAULTS))
    if (typeof value[name] === typeof fallback)
      Object.assign(options, { [name]: value[name] });
  return options;
}

/** Transmission's settings found, each where it is text. */
function transmissionIn(
  value: Record<string, unknown>,
  names: readonly (keyof Transmission)[],
): Partial<Transmission> {
  const found: Partial<Transmission> = {};
  for (const name of names)
    if (typeof value[name] === "string") found[name] = value[name];
  return found;
}

/**
 * Tampermonkey's values, read as the script read them: a list by the rule
 * that passed over what is no text, the scores and the options as its
 * import reads them, and Transmission's settings with the password.
 */
function fromTampermonkey(values: Record<string, unknown>): Found {
  const found: Found = { lists: {}, counts: null, options: null, transmission: null };
  for (const list of LIST_NAMES) {
    const value = unwrapped(values[SCRIPT_KEYS[list]]);
    if (Array.isArray(value)) found.lists[list] = readList(list, value);
  }
  const counts = unwrapped(values[SCRIPT_KEYS.counts]);
  if (isObject(counts)) found.counts = readScores(counts);
  const options = unwrapped(values[SCRIPT_KEYS.options]);
  if (isObject(options)) found.options = optionsIn(options);
  const transmission = unwrapped(values[SCRIPT_KEYS.transmission]);
  if (isObject(transmission))
    found.transmission = transmissionIn(transmission, [
      ...FILED_TRANSMISSION,
      "password",
    ]);
  return found;
}

/**
 * The script's export, read as its import reads it: each entry of a list
 * as text, the scores and the options as they are, and of Transmission's
 * settings what the export holds, which is never the password.
 */
function fromExport(data: Record<string, unknown>): Found {
  const found: Found = { lists: {}, counts: null, options: null, transmission: null };
  for (const list of LIST_NAMES) {
    const value = data[list];
    if (Array.isArray(value)) found.lists[list] = readList(list, value.map(String));
  }
  if (isObject(data.counts)) found.counts = readScores(data.counts);
  if (isObject(data.options)) found.options = optionsIn(data.options);
  if (isObject(data.transmission))
    found.transmission = transmissionIn(data.transmission, FILED_TRANSMISSION);
  return found;
}

const nothingFound = (found: Found) =>
  !Object.keys(found.lists).length &&
  !found.counts &&
  !found.options &&
  !found.transmission;

/** The script's values in `text`, in either form, read tolerantly. */
export function readScriptValues(text: string): Read {
  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    return {
      refusal:
        "This is not JSON. Copy all of what the Storage tab shows, or pick the file of the script's Export.",
    };
  }
  let found: Found | null = null;
  if (isObject(data)) {
    const values =
      !hasAny(data, TAMPERMONKEY_KEYS) && isObject(data.data) ? data.data : data;
    if (hasAny(values, TAMPERMONKEY_KEYS)) found = fromTampermonkey(values);
    else if (hasAny(data, EXPORT_KEYS)) found = fromExport(data);
  }
  if (!found || nothingFound(found))
    return { refusal: "No lists, scores or settings of EH nHanced are in it." };
  return { found };
}

/** What each list's entries are called, one and several. */
const ENTRY_WORDS: Record<ListName, [string, string]> = {
  artists: ["artist", "artists"],
  content: ["content tag", "content tags"],
  formats: ["format", "formats"],
  languages: ["language", "languages"],
};

const counted = (count: number, [one, several]: [string, string]) =>
  `${count} ${count === 1 ? one : several}`;

/** Words as a list in English: "a", "a and b", "a, b, and c". */
const listed = (words: readonly string[]) =>
  new Intl.ListFormat("en", { type: "conjunction" }).format(words);

/**
 * What was found, in words: "12 artists, 40 content tags, 85 scores, the
 * options, and the Transmission settings". Of Transmission's settings it
 * says nothing but that they are there.
 */
export function foundWords(found: Found): string {
  const parts = LIST_NAMES.filter((list) => found.lists[list]).map((list) =>
    counted(found.lists[list]?.length ?? 0, ENTRY_WORDS[list]),
  );
  if (found.counts)
    parts.push(counted(Object.keys(found.counts).length, ["score", "scores"]));
  if (found.options) parts.push("the options");
  if (found.transmission) parts.push("the Transmission settings");
  return listed(parts) || "nothing";
}

/** What an import keeps: the values that change, Transmission's settings that change, and what it did, in words. */
export type Imported = {
  values: Partial<Settings>;
  transmission: Partial<Transmission> | null;
  said: string;
};

/**
 * What is kept once `found` is imported into `kept`, as the script's import
 * does it: each list it has merged into the one kept, or in its place, the
 * scores merged by the larger count of each tag, or in their place, and its
 * options and Transmission's settings over those kept. What it did is said
 * as the script says it: how many entries each list gained, and how many
 * scores were read.
 */
export function imported(kept: Settings, found: Found, how: How): Imported {
  const values: Partial<Settings> = {};
  const parts: string[] = [];
  for (const list of LIST_NAMES) {
    const items = found.lists[list];
    if (!items) continue;
    const { list: next, added } = withAdded(
      list,
      how === "replace" ? [] : kept[list],
      items,
    );
    values[list] = next;
    parts.push(counted(added, ENTRY_WORDS[list]));
  }
  if (found.counts) {
    values.counts = mergedScores(how === "replace" ? {} : kept.counts, found.counts);
    parts.push(counted(Object.keys(found.counts).length, ["score", "scores"]));
  }
  if (found.options) {
    values.options = { ...kept.options, ...found.options };
    parts.push("the options");
  }
  if (found.transmission) parts.push("the Transmission settings");
  return { values, transmission: found.transmission, said: listed(parts) };
}

/** What the script's Download names its file, by the day it is written. */
export const exportName = (now = new Date()) =>
  `nexh-settings-${now.toISOString().slice(0, 10)}.json`;

/**
 * The script's file of what is kept, as its Export writes it: its version,
 * the four lists, the scores, the options and Transmission's settings
 * without the password, which is never exported.
 */
export function exportFile(kept: Settings, transmission: Transmission): string {
  const data: Record<string, unknown> = { version: 1 };
  for (const list of LIST_NAMES) data[list] = kept[list];
  data.counts = kept.counts;
  data.options = kept.options;
  data.transmission = Object.fromEntries(
    FILED_TRANSMISSION.map((name) => [name, transmission[name]]),
  );
  return JSON.stringify(data, null, 2);
}
