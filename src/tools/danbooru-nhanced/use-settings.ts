// The tool's settings on the options page: read once, shown as they are
// changed, kept in the browser's storage at once, and changed on the page as
// they are changed elsewhere (a search saved in Danbooru's page, another
// options page).
import { useCallback, useEffect, useRef, useState } from "react";
import * as settings from "./settings";
import {
  readSetting,
  SETTING_NAMES,
  type SettingName,
  type Settings,
} from "./settings";

export type KeptSettings = {
  /** What is kept; null until it has been read. */
  kept: Settings | null;
  /**
   * Keep `values`, each as its rule reads it. The page shows them at once; a
   * value that could not be kept is read back from the storage, and the
   * promise is rejected.
   */
  change: (values: Partial<Settings>) => Promise<void>;
};

const written = (value: unknown) => JSON.stringify(value);

export function useSettings(): KeptSettings {
  const [kept, setKept] = useState<Settings | null>(null);
  const shown = useRef<Settings | null>(null);
  // What this page has written and not heard back yet, by name, in order:
  // the storage tells of every change, this page's own too, and an older one
  // of its own that is heard after a newer one is shown is not shown again.
  const unheard = useRef(new Map<SettingName, string[]>());

  // A value shown, once they have all been read.
  const show = useCallback((values: Partial<Settings>) => {
    if (!shown.current) return;
    shown.current = { ...shown.current, ...values };
    setKept(shown.current);
  }, []);

  useEffect(() => {
    let gone = false;
    const stops = SETTING_NAMES.map((name) =>
      settings.watch(name, (value) => {
        const own = unheard.current.get(name) ?? [];
        const at = own.indexOf(written(value));
        if (at !== -1) own.splice(0, at + 1);
        else if (written(shown.current?.[name]) !== written(value))
          show({ [name]: value });
      }),
    );
    void settings.getAll().then((all) => {
      if (gone || shown.current) return;
      shown.current = all;
      setKept(all);
    });
    return () => {
      gone = true;
      for (const stop of stops) stop();
    };
  }, [show]);

  const change = useCallback(
    async (values: Partial<Settings>) => {
      const read: Partial<Settings> = {};
      for (const [name, value] of Object.entries(values) as [SettingName, unknown][]) {
        const next = readSetting(name, value);
        // A value that is kept already is not written again: the storage
        // would not tell of it.
        if (written(next) === written(shown.current?.[name])) continue;
        Object.assign(read, { [name]: next });
        const own = unheard.current.get(name) ?? [];
        own.push(written(next));
        unheard.current.set(name, own);
      }
      const names = Object.keys(read) as SettingName[];
      if (!names.length) return;
      show(read);
      try {
        await settings.setSome(read);
      } catch (error) {
        for (const name of names) unheard.current.delete(name);
        const now = await settings.getAll();
        show(Object.fromEntries(names.map((name) => [name, now[name]])));
        throw error;
      }
    },
    [show],
  );

  return { kept, change };
}
