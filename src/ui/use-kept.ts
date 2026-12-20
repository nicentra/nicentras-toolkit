// A tool's settings on the options page: read once, shown as they are
// changed, kept in the browser's storage at once, and changed on the page as
// they are changed elsewhere (in a site's page, on another options page).
// Each tool hands over how it keeps them (`KeptStore`, of its `settings.ts`).
import { useCallback, useEffect, useRef, useState } from "react";

/** How a tool keeps its settings, by name, each read through its rule. */
export type KeptStore<S extends object> = {
  /** Every setting's name. */
  names: readonly (keyof S)[];
  /** What a value is read as, by its rule. */
  read: <K extends keyof S>(name: K, value: unknown) => S[K];
  getAll: () => Promise<S>;
  /** Keep several values at once, each as its rule reads it. */
  setSome: (values: Partial<S>) => Promise<void>;
  /** Hear of each change of a value, wherever it is made. Gives back what stops it. */
  watch: <K extends keyof S>(name: K, heard: (value: S[K]) => void) => () => void;
};

export type Kept<S extends object> = {
  /** What is kept; null until it has been read. */
  kept: S | null;
  /**
   * Keep `values`, each as its rule reads it. The page shows them at once; a
   * value that could not be kept is read back from the storage, and the
   * promise is rejected.
   */
  change: (values: Partial<S>) => Promise<void>;
};

const written = (value: unknown) => JSON.stringify(value);

/** The settings of `store`, which is the same object at every render (a module's constant). */
export function useKept<S extends object>(store: KeptStore<S>): Kept<S> {
  const [kept, setKept] = useState<S | null>(null);
  const shown = useRef<S | null>(null);
  // What this page has written and not heard back yet, by name, in order:
  // the storage tells of every change, this page's own too, and an older one
  // of its own that is heard after a newer one is shown is not shown again.
  const unheard = useRef(new Map<keyof S, string[]>());

  // A value shown, once they have all been read.
  const show = useCallback((values: Partial<S>) => {
    if (!shown.current) return;
    shown.current = { ...shown.current, ...values };
    setKept(shown.current);
  }, []);

  useEffect(() => {
    let gone = false;
    const stops = store.names.map((name) =>
      store.watch(name, (value) => {
        const own = unheard.current.get(name) ?? [];
        const at = own.indexOf(written(value));
        if (at !== -1) own.splice(0, at + 1);
        else if (written(shown.current?.[name]) !== written(value))
          show({ [name]: value } as unknown as Partial<S>);
      }),
    );
    void store.getAll().then((all) => {
      if (gone || shown.current) return;
      shown.current = all;
      setKept(all);
    });
    return () => {
      gone = true;
      for (const stop of stops) stop();
    };
  }, [show, store]);

  const change = useCallback(
    async (values: Partial<S>) => {
      const read: Partial<S> = {};
      for (const [name, value] of Object.entries(values) as [keyof S, unknown][]) {
        const next = store.read(name, value);
        // A value that is kept already is not written again: the storage
        // would not tell of it.
        if (written(next) === written(shown.current?.[name])) continue;
        read[name] = next;
        const own = unheard.current.get(name) ?? [];
        own.push(written(next));
        unheard.current.set(name, own);
      }
      const names = Object.keys(read) as (keyof S)[];
      if (!names.length) return;
      show(read);
      try {
        await store.setSome(read);
      } catch (error) {
        for (const name of names) unheard.current.delete(name);
        const now = await store.getAll();
        const back: Partial<S> = {};
        for (const name of names) back[name] = now[name];
        show(back);
        throw error;
      }
    },
    [show, store],
  );

  return { kept, change };
}
