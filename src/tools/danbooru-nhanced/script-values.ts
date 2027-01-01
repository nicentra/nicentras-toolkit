// What the user script kept in Tampermonkey, brought over once: the JSON the
// owner pastes from the script's Storage tab, or a file of it. Nobody has seen
// the form Tampermonkey gives it in on the owner's machine, so it is read
// tolerantly: the object of the script's values, or an object that holds it
// under `data` (as a backup's `.storage.json` may), each value as it is or
// written as JSON. A key that is none of the script's is passed over, and
// every value is read through its rule (`settings.ts`).
import { readSearchFile } from "./saved-searches";
import {
  isSettingName,
  readSetting,
  type SavedSearch,
  type SettingName,
  type Settings,
} from "./settings";

/** The values the script kept: all of the tool's but those of its own (#111). */
type ScriptName = Exclude<SettingName, "showText">;
const isScriptName = (name: string): name is ScriptName =>
  isSettingName(name) && name !== "showText";

/** What was found of the script's values. */
export type Found = {
  /** The saved searches, where the values have them. */
  searches: SavedSearch[] | null;
  /** The other values found, as their rules read them. */
  settings: Partial<Pick<Settings, Exclude<ScriptName, "savedSearches">>>;
};

/** What reading gives: what was found, or why nothing was. */
export type Read = { found: Found } | { refusal: string };

/** What each value is called, where the page says which were found. */
export const SETTING_WORDS: Record<Exclude<ScriptName, "savedSearches">, string> = {
  toolbarItems: "the filter bar's controls",
  tagButtons: "the buttons beside the tags",
  hoverPreview: "the preview on hover",
  hoverDelay: "the delay before the preview",
  crossPage: "the preview across pages",
  preloadRange: "how far the preview loads ahead",
  imageQuality: "the preview's image quality",
  sound: "the videos' sound",
  volume: "the videos' volume",
  loopVideos: "looping the videos",
  galleryMode: "the gallery mode",
};

/** A value as the script kept it, or as JSON of it. */
function unwrapped(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasScriptKeys = (value: Record<string, unknown>) =>
  Object.keys(value).some(isScriptName);

/** The script's values in `text`, read tolerantly. */
export function readScriptValues(text: string): Read {
  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    return { refusal: "This is not JSON. Copy all of what the Storage tab shows." };
  }
  // The script's own file of saved searches, given here by mistake, is read
  // as what it is.
  const searches = readSearchFile(data);
  if (searches) return { found: { searches, settings: {} } };

  const values = !isObject(data)
    ? null
    : !hasScriptKeys(data) && isObject(data.data)
      ? data.data
      : data;
  if (!values || !hasScriptKeys(values))
    return { refusal: "None of Danbooru nHanced's values are in it." };

  const found: Found = { searches: null, settings: {} };
  for (const [name, value] of Object.entries(values)) {
    if (!isScriptName(name) || value === undefined || value === null) continue;
    const read = readSetting(name, unwrapped(value));
    if (name === "savedSearches") found.searches = read as SavedSearch[];
    else Object.assign(found.settings, { [name]: read });
  }
  return { found };
}

/** What was found, in words: "12 saved searches, and the buttons beside the tags". */
export function foundWords({ searches, settings }: Found): string {
  const parts: string[] = [];
  if (searches)
    parts.push(
      `${searches.length} saved ${searches.length === 1 ? "search" : "searches"}`,
    );
  const named = (Object.keys(settings) as (keyof Found["settings"])[]).map(
    (name) => SETTING_WORDS[name],
  );
  if (named.length) parts.push(`the settings of ${listed(named)}`);
  return listed(parts) || "nothing";
}

/** Words as a list in English: "a", "a and b", "a, b, and c". */
const listed = (words: readonly string[]) =>
  new Intl.ListFormat("en", { type: "conjunction" }).format(words);
