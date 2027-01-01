// What the tool keeps, in `browser.storage.local`, each key under the tool's
// own name: what the user script kept in Tampermonkey, by the script's
// meaning (its four lists, the scores, its options and Transmission's
// settings), each with the script's default and read through the script's
// rule for it, wherever it is read: here, in the page and by the import.
//
// Transmission's settings, and LANraragi's, are kept apart from the others,
// which the page reads: only the background script and the options page read
// them, and the page never reads a password, a key or an address.
import { storage, type WxtStorageItem } from "#imports";
import { readList, readScores } from "./lists";

/** The script's options of the query builder. */
export type Options = {
  /** The tags that are not chosen are sorted by how often they were searched before by name. */
  scoreSorting: boolean;
};

export const OPTION_DEFAULTS: Options = { scoreSorting: true };

/** The options, each where it has its default's type, as the script's import takes them. */
export function readOptions(value: unknown = {}): Options {
  const options = { ...OPTION_DEFAULTS };
  if (typeof value !== "object" || value === null) return options;
  for (const [name, fallback] of Object.entries(OPTION_DEFAULTS)) {
    const given = (value as Record<string, unknown>)[name];
    if (typeof given === typeof fallback) Object.assign(options, { [name]: given });
  }
  return options;
}

/**
 * Each value the page and the options page read, by the name the script's
 * export gives it, and its rule: given nothing (`undefined`), a rule gives
 * the default.
 */
const RULES = {
  /** The artists' names, bare. */
  artists: (value?: unknown) => readList("artists", value),
  /** The content tags, each with its namespace. */
  content: (value?: unknown) => readList("content", value),
  /** The formats (`o:`), bare. */
  formats: (value?: unknown) => readList("formats", value),
  /** The languages (`l:`), bare. */
  languages: (value?: unknown) => readList("languages", value),
  /** How often each tag was searched. */
  counts: readScores,
  options: readOptions,
} satisfies Record<string, (value?: unknown) => unknown>;

export type Settings = { [K in keyof typeof RULES]: ReturnType<(typeof RULES)[K]> };
export type SettingName = keyof Settings;

/** Every value the page reads, in the order of the script's export. */
export const SETTING_NAMES = Object.keys(RULES) as SettingName[];

/** What a value is read as, by its rule: `undefined` is nothing kept. */
export function readSetting<K extends SettingName>(
  name: K,
  value: unknown,
): Settings[K] {
  return RULES[name](value ?? undefined) as Settings[K];
}

/** Every value as it is read where nothing is kept: the script's defaults. */
export const DEFAULTS: Settings = Object.fromEntries(
  SETTING_NAMES.map((name) => [name, readSetting(name, undefined)]),
) as Settings;

type Items = { [K in SettingName]: WxtStorageItem<Settings[K], Record<string, never>> };

const ITEMS = Object.fromEntries(
  SETTING_NAMES.map((name) => [
    name,
    storage.defineItem(`local:ehNhanced.${name}`, { fallback: DEFAULTS[name] }),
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
 * Hear of each change of a value, wherever it is made (the options page, an
 * E-Hentai tab), as its rule reads it. Gives back what stops it.
 */
export function watch<K extends SettingName>(
  name: K,
  heard: (value: Settings[K]) => void,
): () => void {
  return ITEMS[name].watch((value) => heard(readSetting(name, value)));
}

/**
 * Transmission's settings: where its RPC is, and who signs in to it. The
 * password is a secret, as Media Toolkit's token is: it is never shown,
 * logged, put into an error or exported.
 */
export type Transmission = {
  url: string;
  username: string;
  password: string;
  downloadDir: string;
};

export const TRANSMISSION_DEFAULTS: Transmission = {
  url: "http://localhost:9091/transmission/rpc",
  username: "",
  password: "",
  downloadDir: "",
};

/**
 * Transmission's settings, each where it is text, else its default; an
 * empty address is the default one, as the script's settings keep it.
 */
export function readTransmission(value: unknown = {}): Transmission {
  const given = typeof value === "object" && value !== null ? value : {};
  const text = (name: keyof Transmission) => {
    const field = (given as Record<string, unknown>)[name];
    return typeof field === "string" ? field : TRANSMISSION_DEFAULTS[name];
  };
  return {
    url: text("url").trim() || TRANSMISSION_DEFAULTS.url,
    username: text("username"),
    password: text("password"),
    downloadDir: text("downloadDir"),
  };
}

/**
 * Settings that are kept together, read by `read`. The writes go one after
 * the other, each change over what the one before it wrote, so that none is
 * lost.
 */
function keptTogether<T extends object>(
  key: `local:${string}`,
  read: (value?: unknown) => T,
) {
  const item = storage.defineItem<T>(key, { fallback: read() });
  const get = async () => read(await item.getValue());
  let writing: Promise<void> = Promise.resolve();
  return {
    get,
    /** Keep `changes`, the others staying as they are. */
    set: (changes: Partial<T>): Promise<void> => {
      // A write that failed holds up none after it.
      writing = writing
        .catch(() => undefined)
        .then(async () => item.setValue(read({ ...(await get()), ...changes })));
      return writing;
    },
    /** Hear of each change, wherever it is made. Gives back what stops it. */
    watch: (heard: (value: T) => void): (() => void) =>
      item.watch((value) => heard(read(value))),
  };
}

const TRANSMISSION = keptTogether("local:ehNhanced.transmission", readTransmission);

/** Transmission's settings as they are kept now, their changes, and what hears of each. */
export const getTransmission = TRANSMISSION.get;
export const setTransmission = TRANSMISSION.set;
export const watchTransmission = TRANSMISSION.watch;

/**
 * Where the owner's LANraragi is, which is nowhere until the owner says so,
 * and its API key, where it asks for one. The key is a secret, as
 * Transmission's password is, and the address is nobody's but the owner's:
 * the sites' pages are told neither.
 */
export type Lanraragi = { url: string; apiKey: string };

/** LANraragi's settings, each where it is text, else empty. */
export function readLanraragi(value: unknown = {}): Lanraragi {
  const { url, apiKey } = (value ?? {}) as Record<string, unknown>;
  return {
    url: typeof url === "string" ? url.trim() : "",
    apiKey: typeof apiKey === "string" ? apiKey : "",
  };
}

const LANRARAGI = keptTogether("local:ehNhanced.lanraragi", readLanraragi);

/**
 * LANraragi's settings as they are kept now, and what hears of their
 * changes. They are changed by `keepLanraragi` of `library.ts`, which
 * forgets the library of an address that is another now.
 */
export const getLanraragi = LANRARAGI.get;
export const setLanraragi = LANRARAGI.set;
export const watchLanraragi = LANRARAGI.watch;
