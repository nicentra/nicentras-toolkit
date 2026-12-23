// What the tool keeps, in `browser.storage.local`, each key under the tool's
// own name, with its default, and read through its rule wherever it is read:
// here, by the page on pixiv, and by what another tool asks of this one.
import { storage, type WxtStorageItem } from "#imports";
import { isLinkHost, type LinkHost } from "./link";

/**
 * Each value the tool keeps, and its rule for reading it: given nothing
 * (`undefined`), a rule gives the default.
 */
const RULES = {
  /** Where the link copied of a work goes: pixiv itself, or phixiv, which Discord shows whole. */
  linkHost: (value: unknown = "www.pixiv.net"): LinkHost =>
    isLinkHost(value) ? value : "www.pixiv.net",
  /** Whether sharing a work follows its artist too. */
  follow: (value: unknown = true) => value !== false,
} satisfies Record<string, (value?: unknown) => unknown>;

export type Settings = { [K in keyof typeof RULES]: ReturnType<(typeof RULES)[K]> };
export type SettingName = keyof Settings;

/** Every value the tool keeps. */
export const SETTING_NAMES = Object.keys(RULES) as SettingName[];

/** What a value is read as, by its rule: `undefined` is nothing kept. */
export function readSetting<K extends SettingName>(
  name: K,
  value: unknown,
): Settings[K] {
  // The rule's parameter has a default, which `null` would not take.
  return RULES[name](value ?? undefined) as Settings[K];
}

/** Every value as it is read where nothing is kept: the defaults. */
export const DEFAULTS: Settings = Object.fromEntries(
  SETTING_NAMES.map((name) => [name, readSetting(name, undefined)]),
) as Settings;

type Items = { [K in SettingName]: WxtStorageItem<Settings[K], Record<string, never>> };

const ITEMS = Object.fromEntries(
  SETTING_NAMES.map((name) => [
    name,
    storage.defineItem(`local:pixivNhanced.${name}`, { fallback: DEFAULTS[name] }),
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
 * tab of pixiv), as its rule reads it. Gives back what stops it.
 */
export function watch<K extends SettingName>(
  name: K,
  heard: (value: Settings[K]) => void,
): () => void {
  return ITEMS[name].watch((value) => heard(readSetting(name, value)));
}
