// What the tool keeps, in `browser.storage.local`, each key under the tool's
// own name: the values the user script kept in Tampermonkey, by the script's
// names, each with the script's default and read through the script's rule for
// it (`RULES`), wherever it is read: here, by the page and by the import; and
// one of the tool's own, which the script never kept (`followOnPixiv`, #76).
import { storage, type WxtStorageItem } from "#imports";

/** A search the owner saved: its name, empty where it is called by its query. */
export type SavedSearch = { name: string; query: string };

/** What a saved search is called: its name, or its query where it has none. */
export const shownName = (search: SavedSearch) => search.name || search.query;

/**
 * The filter bar's controls, in their default order, as the script lists them.
 * The preview's toggles are the preview's to show; their place is kept here.
 */
export const TOOLBAR_ITEMS = [
  { id: "order", label: "Order" },
  { id: "rating", label: "Rating" },
  { id: "date", label: "Date" },
  { id: "favorites", label: "Favorites", hint: "Only shown when signed in." },
  { id: "spacer", label: "Spacer", hint: "Pushes what follows it to the right." },
  { id: "preview", label: "Preview toggle" },
  { id: "sound", label: "Sound toggle" },
  { id: "saved", label: "Saved searches" },
] as const satisfies readonly { id: string; label: string; hint?: string }[];

export type ToolbarId = (typeof TOOLBAR_ITEMS)[number]["id"];

/** A control of the bar, and whether it is shown. */
export type ToolbarItem = { id: ToolbarId; visible: boolean };

/** How the preview loads a picture: the sample where it will do, or the original always. */
export type ImageQuality = "auto" | "original";

/** A whole number within bounds, or `fallback` where `value` is no number. */
export function clampInt(value: unknown, min: number, max: number, fallback: number) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(Math.max(number, min), max) : fallback;
}

/** On unless it is off: the script's settings that start on. */
const notOff = (value: unknown = true) => value !== false;
/** Off unless it is on: the script's settings that start off. */
const onlyOn = (value: unknown = false) => value === true;

/**
 * The saved searches: each entry with a query that is text, and a name where
 * it has one that is text.
 */
export function readSavedSearches(value: unknown = []): SavedSearch[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item): item is { name?: unknown; query: string } =>
        typeof item === "object" && item !== null && typeof item.query === "string",
    )
    .map((item) => ({
      name: typeof item.name === "string" ? item.name : "",
      query: item.query,
    }));
}

const isToolbarId = (id: unknown): id is ToolbarId =>
  TOOLBAR_ITEMS.some((item) => item.id === id);

/**
 * The bar's controls in the order kept, each once, with those the list lacks
 * (added in a later version) appended, shown; an id it does not know is
 * passed over.
 */
export function readToolbarItems(value: unknown = null): ToolbarItem[] {
  const items: ToolbarItem[] = [];
  for (const item of Array.isArray(value) ? (value as unknown[]) : []) {
    if (typeof item !== "object" || item === null) continue;
    const { id, visible } = item as { id?: unknown; visible?: unknown };
    if (isToolbarId(id) && !items.some((had) => had.id === id))
      items.push({ id, visible: visible !== false });
  }
  for (const { id } of TOOLBAR_ITEMS) {
    if (!items.some((item) => item.id === id)) items.push({ id, visible: true });
  }
  return items;
}

/** The volume of the preview's videos, from 0 to 1. */
export function readVolume(value: unknown = 1): number {
  const volume = Number(value);
  return Number.isFinite(volume) ? Math.min(Math.max(volume, 0), 1) : 1;
}

/**
 * Each value the tool keeps, by the script's name, and the script's rule for
 * reading it: given nothing (`undefined`), a rule gives the default.
 */
const RULES = {
  /** The searches saved from the bar, in the owner's order. */
  savedSearches: readSavedSearches,
  /** The bar's controls, in the order they are shown, and which are. */
  toolbarItems: readToolbarItems,
  /** + and − beside the sidebar's tags. */
  tagButtons: notOff,
  /** The preview opens when the pointer rests on a thumbnail. */
  hoverPreview: notOff,
  /** How long it rests first, in ms. */
  hoverDelay: (value: unknown = 1000) => clampInt(value, 0, 10_000, 1000),
  /** The preview goes on to the next or the previous page. */
  crossPage: notOff,
  /** How many posts it loads ahead, each way. */
  preloadRange: (value: unknown = 5) => clampInt(value, 0, 20, 5),
  imageQuality: (value: unknown = "auto"): ImageQuality =>
    value === "original" ? "original" : "auto",
  /** The preview's videos play with sound. */
  sound: onlyOn,
  volume: readVolume,
  loopVideos: notOff,
  /** The site's "Gallery" mode: a click on a thumbnail opens the preview. */
  galleryMode: onlyOn,
  /**
   * Sharing a post's source on pixiv from the preview follows its artist too
   * (#76). The tool's own, and none of the script's values.
   */
  followOnPixiv: notOff,
} satisfies Record<string, (value?: unknown) => unknown>;

export type Settings = { [K in keyof typeof RULES]: ReturnType<(typeof RULES)[K]> };
export type SettingName = keyof Settings;

/** Every value the tool keeps, in the order the script lists them. */
export const SETTING_NAMES = Object.keys(RULES) as SettingName[];

/** Whether `name` is the name of a value the tool keeps. */
export const isSettingName = (name: string): name is SettingName =>
  Object.hasOwn(RULES, name);

/** The values that are the tool's own, which the user script never kept. */
const OWN_NAMES = ["followOnPixiv"] as const satisfies readonly SettingName[];

/** A value the user script kept, by its name: the twelve, not the tool's own. */
export type ScriptName = Exclude<SettingName, (typeof OWN_NAMES)[number]>;

/** Whether `name` is the name of a value the user script kept. */
export const isScriptName = (name: string): name is ScriptName =>
  isSettingName(name) && !(OWN_NAMES as readonly string[]).includes(name);

/** What a value is read as, by its rule: `undefined` is nothing kept. */
export function readSetting<K extends SettingName>(
  name: K,
  value: unknown,
): Settings[K] {
  // The rule's parameter has a default, which `null` would not take.
  return RULES[name](value ?? undefined) as Settings[K];
}

/** Every value as it is read where nothing is kept: the script's defaults. */
export const DEFAULTS: Settings = Object.fromEntries(
  SETTING_NAMES.map((name) => [name, readSetting(name, undefined)]),
) as Settings;

type Items = { [K in SettingName]: WxtStorageItem<Settings[K], Record<string, never>> };

/** The storage item of each value, with the script's default. */
const ITEMS = Object.fromEntries(
  SETTING_NAMES.map((name) => [
    name,
    storage.defineItem(`local:danbooruNhanced.${name}`, { fallback: DEFAULTS[name] }),
  ]),
) as Items;

/** A value as it is kept now, read by its rule. */
export async function get<K extends SettingName>(name: K): Promise<Settings[K]> {
  return readSetting(name, await ITEMS[name].getValue());
}

/** Every value as it is kept now, read by its rule. */
export async function getAll(): Promise<Settings> {
  const kept = await storage.getItems(SETTING_NAMES.map((name) => ITEMS[name]));
  return Object.fromEntries(
    SETTING_NAMES.map((name, at) => [name, readSetting(name, kept[at]?.value)]),
  ) as Settings;
}

/** Keep a value, as its rule reads it. */
export async function set<K extends SettingName>(
  name: K,
  value: Settings[K],
): Promise<void> {
  await ITEMS[name].setValue(readSetting(name, value));
}

/** Keep several values at once, each as its rule reads it. */
export async function setSome(values: Partial<Settings>): Promise<void> {
  await storage.setItems(
    SETTING_NAMES.filter((name) => values[name] !== undefined).map((name) => ({
      item: ITEMS[name],
      value: readSetting(name, values[name]),
    })),
  );
}

/**
 * Hear of each change of a value, wherever it is made (the options page, a
 * Danbooru tab), as its rule reads it. Gives back what stops it.
 */
export function watch<K extends SettingName>(
  name: K,
  heard: (value: Settings[K]) => void,
): () => void {
  return ITEMS[name].watch((value) => heard(readSetting(name, value)));
}
