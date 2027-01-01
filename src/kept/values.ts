// How a tool keeps a value in `browser.storage.local`, read through its rule
// wherever it is read: one that is there or not (a library that was asked
// for), and settings that are kept together (a server's address and its key).
import { storage } from "#imports";

/** A value that is there or not, read by `read`, whose null counts as nothing kept. */
export type KeptOrNot<T> = {
  get: () => Promise<T | null>;
  set: (value: T) => Promise<void>;
  forget: () => Promise<void>;
  /** Hear of each change, wherever it is made. Gives back what stops it. */
  watch: (heard: (value: T | null) => void) => () => void;
};

export function keptOrNot<T>(
  key: `local:${string}` | `session:${string}`,
  read: (value: unknown) => T | null,
): KeptOrNot<T> {
  const item = storage.defineItem<T>(key);
  return {
    get: async () => read(await item.getValue()),
    set: (value) => item.setValue(value),
    forget: () => item.removeValue(),
    watch: (heard) => item.watch((value) => heard(read(value))),
  };
}

/**
 * Settings that are kept together, read by `read`. The writes go one after
 * the other, each change over what the one before it wrote, so that none is
 * lost.
 */
export function keptTogether<T extends object>(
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
