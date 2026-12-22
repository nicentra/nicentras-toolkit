// Which groups of the tools' pages of the options page are folded. The page
// keeps it, not a tool, under a key of its own beside the tools' keys
// (`local:options.folded`): the names of the groups folded, `<tool>/<group>`,
// as the address names a group, which do not change with what a group shows.
// Nothing of a tool's values is in it. It is read and kept as a tool's
// settings are (`useKept`): shown at once, kept at once, and changed on the
// page as another options page changes it.

import { useMemo } from "react";
import { storage } from "#imports";
import { type KeptStore, useKept } from "@/ui/use-kept";

type Kept = { folded: readonly string[] };

const FOLDED = storage.defineItem<unknown>("local:options.folded", { fallback: [] });

/** What is kept, as it is read: the names of the groups folded, each once; anything else, none. */
export function readFolded(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((name): name is string => typeof name === "string"))];
}

const STORE: KeptStore<Kept> = {
  names: ["folded"],
  read: <K extends keyof Kept>(_name: K, value: unknown) =>
    readFolded(value) as Kept[K],
  getAll: async () => ({ folded: readFolded(await FOLDED.getValue()) }),
  setSome: async ({ folded }) => {
    if (folded) await FOLDED.setValue([...folded]);
  },
  watch: <K extends keyof Kept>(_name: K, heard: (value: Kept[K]) => void) =>
    FOLDED.watch((value) => heard(readFolded(value) as Kept[K])),
};

/** The groups folded, and what folds one or unfolds it. */
export type Folding = {
  /** Whether the group `name` (`<tool>/<group>`) is folded. */
  isFolded: (name: string) => boolean;
  /** Fold the group `name`, or unfold it, and keep that. */
  fold: (name: string, folded: boolean) => void;
};

/** The groups folded, as kept; null until they have been read. */
export function useFolding(): Folding | null {
  const { kept, change } = useKept(STORE);
  return useMemo(() => {
    if (!kept) return null;
    const folded = new Set(kept.folded);
    return {
      isFolded: (name) => folded.has(name),
      fold: (name, fold) => {
        if (folded.has(name) === fold) return;
        const next = fold
          ? [...kept.folded, name]
          : kept.folded.filter((each) => each !== name);
        // What could not be kept is read back from the storage, and shown.
        change({ folded: next }).catch(() => undefined);
      },
    };
  }, [kept, change]);
}
