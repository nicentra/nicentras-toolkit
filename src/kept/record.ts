// A record: what a tool remembers of many things of one kind, one key of
// `browser.storage.local` for each, by its number (EH nHanced's galleries that
// were sent, and the versions of galleries; Shoko nHanced's series of
// AniList). It is kept as Twitter nHanced keeps the posts it saw (its
// `seen.ts`): a reader asks for the ones it shows and hears of their changes
// alone, a writer touches only those it writes, each entry is read through its
// rule, and past a limit the oldest go.
import { browser } from "wxt/browser";
import { storage } from "#imports";

/** An entry says when it was written, by which the oldest go first. */
export type Dated = { at: number };

/** A moment as it is kept: ms since the epoch. */
export const isMoment = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

/** The most entries kept of a record: past it, the oldest go. */
export const LIMIT = 10_000;

/** How much room is made once there are more, as a part of the limit: 500 of 10,000. */
const ROOM = 0.05;

/** The entries of a record, by their numbers. */
export type KeptRecord<T extends Dated> = {
  /** What is kept of `ids`: those alone of which something is. */
  get(ids: Iterable<string>): Promise<Map<string, T>>;
  /** Keep `entries`, each over what was kept under its number. */
  set(entries: ReadonlyMap<string, T>): Promise<void>;
  /** How many entries there are. */
  count(): Promise<number>;
  /** Forget every entry. */
  forget(): Promise<void>;
  /**
   * Hear of each change, wherever it is made: the entries that changed as
   * they are kept now, null of one that is forgotten. Gives back what stops
   * it.
   */
  watch(heard: (changed: ReadonlyMap<string, T | null>) => void): () => void;
  /** Keep at most `limit` entries: past it, the oldest go, some more than there are too many. */
  trim(limit?: number): Promise<void>;
};

/**
 * A record under the keys `<name>.<number>` (`ehNhanced.sent.1234567`), each
 * entry read by `read`, whose null counts as nothing kept.
 */
export function defineRecord<T extends Dated>(
  name: string,
  read: (value: unknown) => T | null,
): KeptRecord<T> {
  /** The keys' common start, without the storage area. */
  const prefix = `${name}.`;
  const keyOf = (id: string) => `local:${prefix}${id}` as const;
  const everyKey = async () =>
    (await browser.storage.local.getKeys()).filter((key) => key.startsWith(prefix));

  return {
    async get(ids) {
      const asked = [...new Set(ids)];
      const found = new Map<string, T>();
      if (!asked.length) return found;
      const kept = await storage.getItems(asked.map(keyOf));
      asked.forEach((id, index) => {
        const entry = read(kept[index]?.value);
        if (entry) found.set(id, entry);
      });
      return found;
    },

    async set(entries) {
      if (!entries.size) return;
      await storage.setItems(
        [...entries].map(([id, value]) => ({ key: keyOf(id), value })),
      );
    },

    count: async () => (await everyKey()).length,

    async forget() {
      const keys = await everyKey();
      if (keys.length)
        await storage.removeItems(keys.map((key) => `local:${key}` as const));
    },

    watch(heard) {
      const listener = (changes: Record<string, { newValue?: unknown }>) => {
        const changed = new Map(
          Object.entries(changes)
            .filter(([key]) => key.startsWith(prefix))
            .map(([key, { newValue }]) => [key.slice(prefix.length), read(newValue)]),
        );
        if (changed.size) heard(changed);
      };
      browser.storage.local.onChanged.addListener(listener);
      return () => browser.storage.local.onChanged.removeListener(listener);
    },

    async trim(limit = LIMIT) {
      const keys = await everyKey();
      // The entries are read only past the limit, which takes seconds of a full record.
      if (keys.length <= limit) return;
      const values: Record<string, unknown> = await browser.storage.local.get(keys);
      const entries = keys.map((key) => ({ key, at: read(values[key])?.at }));
      const gone = entries.filter(({ at }) => at === undefined);
      const kept = entries
        .filter((entry): entry is { key: string; at: number } => entry.at !== undefined)
        .toSorted((a, b) => a.at - b.at);
      if (kept.length > limit)
        gone.push(...kept.slice(0, kept.length - (limit - Math.floor(limit * ROOM))));
      await storage.removeItems(gone.map(({ key }) => `local:${key}` as const));
    },
  };
}
