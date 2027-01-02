// What the page holds of what the tool keeps: read once before anything is
// drawn, changed at once where the page changes it (a tag added from the
// builder, a search counted), and kept up to date where it is changed
// elsewhere (the options page, another tab), so that a change counts at once
// everywhere. The settings of the owner's servers are none of it.
import * as settings from "../settings";
import { SETTING_NAMES, type Settings } from "../settings";

export type Kept = {
  /** What is kept, as the page holds it now. */
  readonly now: Settings;
  /**
   * Keep `values`: the page holds them at once, so that a search counted is
   * written before the page is left, and the storage is written after.
   */
  keep: (values: Partial<Settings>) => Promise<void>;
  /** Hear of each change of what the page holds, made here or elsewhere. Gives back what stops it. */
  onChange: (heard: () => void) => () => void;
};

const written = (value: unknown) => JSON.stringify(value);

/** What the tool keeps, read, and held by the page from now on. */
export async function readKept(): Promise<Kept> {
  const now = await settings.getAll();
  const listeners = new Set<() => void>();
  const changed = () => {
    for (const heard of listeners) heard();
  };
  for (const name of SETTING_NAMES) {
    settings.watch(name, (value) => {
      if (written(value) === written(now[name])) return;
      Object.assign(now, { [name]: value });
      changed();
    });
  }
  return {
    now,
    keep: async (values) => {
      const read = Object.fromEntries(
        Object.entries(values).map(([name, value]) => [
          name,
          settings.readSetting(name as keyof Settings, value),
        ]),
      ) as Partial<Settings>;
      Object.assign(now, read);
      changed();
      await settings.setSome(read);
    },
    onChange: (heard) => {
      listeners.add(heard);
      return () => listeners.delete(heard);
    },
  };
}
