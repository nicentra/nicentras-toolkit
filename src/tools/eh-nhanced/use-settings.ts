// The tool's values on the options page (`useKept` of `src/ui/use-kept.ts`):
// read once, shown as they are changed, kept in the browser's storage at
// once, and changed on the page as they are changed elsewhere (a tag added
// or a search counted in an E-Hentai tab, another options page).
import { type Kept, type KeptStore, useKept } from "@/ui/use-kept";
import * as settings from "./settings";
import type { Settings } from "./settings";

export type KeptSettings = Kept<Settings>;

const STORE: KeptStore<Settings> = {
  names: settings.SETTING_NAMES,
  read: settings.readSetting,
  getAll: settings.getAll,
  setSome: settings.setSome,
  watch: settings.watch,
};

export function useSettings(): KeptSettings {
  return useKept(STORE);
}
