import { browser } from "wxt/browser";
// What Twitter nHanced remembers of the posts it sees on Twitter (#81): each
// post whose own bar showed it liked or retweeted, with both facts and when
// that was seen. It is "seen liked in this browser", not "liked": a post
// liked on the phone and never seen here is not among them. Danbooru
// nHanced's preview reads it, to show whether a post's source on Twitter is
// shared already (`getSeen` and `watchSeen`, and nothing else of this);
// Twitter nHanced's part in Twitter's page alone writes it (`createRecorder`).
//
// One key per post, `local:twitterNhanced.seen.<id>`, so that a reader asks
// for one post and hears of that post's changes alone, and a writer touches
// only the posts it saw. Each entry is read through its rule, and one the
// rule refuses counts as not seen.
//
// A page writes at most once a second, and only the posts whose state
// changed from what is kept: a post seen with neither like nor retweet is
// taken out. At most `LIMIT` posts are kept, the oldest by `at` going first,
// some at once (`trim`), which is checked once a page writes down its first
// new post, and again after each `CHECK_EVERY` more: not on every write.
import { storage } from "#imports";
import { isStatusId } from "./link";

/** What a post's own bar shows: liked (`unlike`), retweeted (`unretweet`). */
export type Sight = { liked: boolean; retweeted: boolean };

/** A post as it was seen: liked, retweeted, or both, and when (ms since the epoch). */
export type Seen = Sight & { at: number };

/** The most posts kept: past it, the oldest go. */
export const LIMIT = 10_000;

/** How much room is made once there are more, as a part of the limit: 500 of 10,000. */
const ROOM = 0.05;

/** How many posts a page writes down anew between two checks of `LIMIT`. */
export const CHECK_EVERY = 100;

/** How long a page waits between two writes, in ms. */
export const WRITE_EVERY = 1_000;

/** The keys' common start, without the storage area. */
const PREFIX = "twitterNhanced.seen.";

const keyOf = (id: string) => `local:${PREFIX}${id}` as const;

/**
 * A kept entry, by its rule: liked and retweeted as booleans, at least one
 * of them so, and a moment. Anything else is null: not seen.
 */
export function readSeen(value: unknown): Seen | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { liked, retweeted, at } = value as Record<string, unknown>;
  if (typeof liked !== "boolean" || typeof retweeted !== "boolean") return null;
  if (!liked && !retweeted) return null;
  if (typeof at !== "number" || !Number.isFinite(at) || at <= 0) return null;
  return { liked, retweeted, at };
}

/** What is kept of the post `id`, or null where it was not seen liked or retweeted. */
export async function getSeen(id: string): Promise<Seen | null> {
  if (!isStatusId(id)) return null;
  return readSeen(await storage.getItem(keyOf(id)));
}

/**
 * Hear of each change of what is kept of the post `id`, made in any tab of
 * Twitter. Gives back what stops it.
 */
export function watchSeen(id: string, heard: (seen: Seen | null) => void): () => void {
  if (!isStatusId(id)) return () => undefined;
  return storage.watch(keyOf(id), (value) => heard(readSeen(value)));
}

/** Every key kept under the prefix, without the area. */
const everyKey = async () =>
  (await browser.storage.local.getKeys()).filter((key) => key.startsWith(PREFIX));

/**
 * Every key kept under the prefix, without the area, with what its rule
 * reads of it. The keys are listed first, and only the record's values are
 * read: this runs in Twitter's page, which must never hold the other
 * tools' values (Media Toolkit's token, Transmission's password).
 */
async function everyEntry(): Promise<{ key: string; seen: Seen | null }[]> {
  const keys = await everyKey();
  if (!keys.length) return [];
  const values: Record<string, unknown> = await browser.storage.local.get(keys);
  return Object.entries(values).map(([key, value]) => ({
    key,
    seen: isStatusId(key.slice(PREFIX.length)) ? readSeen(value) : null,
  }));
}

/** How many posts are remembered: those whose entry reads as seen. */
export async function countSeen(): Promise<number> {
  return (await everyEntry()).filter(({ seen }) => seen).length;
}

/** Forget every post. */
export async function forgetSeen(): Promise<void> {
  const keys = (await everyEntry()).map(({ key }) => `local:${key}` as const);
  if (keys.length) await storage.removeItems(keys);
}

/**
 * Hear of each change of what is remembered, of any post: the options page's
 * count. Gives back what stops it.
 */
export function watchEverySeen(heard: () => void): () => void {
  const listener = (changes: Record<string, unknown>) => {
    if (Object.keys(changes).some((key) => key.startsWith(PREFIX))) heard();
  };
  browser.storage.local.onChanged.addListener(listener);
  return () => browser.storage.local.onChanged.removeListener(listener);
}

/**
 * Keep at most `limit` posts. Past it, every entry the rule refuses goes, and
 * the oldest by `at`, some more of them than there are too many (`ROOM`): only
 * then are the entries read, which takes seconds of a full record, with every
 * write waiting meanwhile (2.7 s, measured in Firefox 162; its keys, 0.1 s).
 */
export async function trim(limit = LIMIT): Promise<void> {
  if ((await everyKey()).length <= limit) return;
  const entries = await everyEntry();
  const gone = entries.filter(({ seen }) => !seen).map(({ key }) => key);
  const kept = entries
    .flatMap(({ key, seen }) => (seen ? [{ key, at: seen.at }] : []))
    .sort((a, b) => a.at - b.at);
  if (kept.length > limit) {
    const left = limit - Math.floor(limit * ROOM);
    gone.push(...kept.slice(0, kept.length - left).map(({ key }) => key));
  }
  if (gone.length)
    await storage.removeItems(gone.map((key) => `local:${key}` as const));
}

/**
 * Write down what was seen of posts, where it differs from what is kept: a
 * post liked or retweeted with the moment `at`, a post with neither taken
 * out. Gives back how many posts were written down anew.
 */
export async function writeSeen(
  sights: ReadonlyMap<string, Sight>,
  at: number = Date.now(),
): Promise<number> {
  const ids = [...sights.keys()].filter(isStatusId);
  if (!ids.length) return 0;
  const kept = await storage.getItems(ids.map(keyOf));
  const set: { key: ReturnType<typeof keyOf>; value: Seen }[] = [];
  const gone: ReturnType<typeof keyOf>[] = [];
  let added = 0;
  ids.forEach((id, index) => {
    const sight = sights.get(id);
    const value = kept[index]?.value ?? null;
    const was = readSeen(value);
    if (!sight) return;
    if (!sight.liked && !sight.retweeted) {
      if (value !== null) gone.push(keyOf(id));
      return;
    }
    if (was?.liked === sight.liked && was.retweeted === sight.retweeted) return;
    if (!was) added += 1;
    set.push({ key: keyOf(id), value: { ...sight, at } });
  });
  if (set.length) await storage.setItems(set);
  if (gone.length) await storage.removeItems(gone);
  return added;
}

/** What a page of Twitter writes down with: what it sees, in batches. */
export type Recorder = {
  /** What the page sees of the post `id` now. */
  note(id: string, sight: Sight): void;
  /** Write what is noted at once, after the write under way: the page is about to move on. */
  flush(): Promise<void>;
};

/**
 * A page's recorder: what it notes is written at most once every `every`
 * ms, the first at once, and only where the page sees a post otherwise than
 * it saw it last; `writeSeen` then writes only what differs from what is
 * kept. Once it writes down its first new post, and after each `checkEvery`
 * more, it trims what is kept to `limit`, beside what it writes.
 */
export function createRecorder({
  every = WRITE_EVERY,
  checkEvery = CHECK_EVERY,
  limit = LIMIT,
}: { every?: number; checkEvery?: number; limit?: number } = {}): Recorder {
  /** What the page saw of each post when it last noted it. */
  const noted = new Map<string, string>();
  const pending = new Map<string, Sight>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing: Promise<void> | null = null;
  let last = Number.NEGATIVE_INFINITY;
  let checked = false;
  let addedSince = 0;

  const run = (): Promise<void> => {
    const batch = new Map(pending);
    pending.clear();
    last = Date.now();
    writing = (async () => {
      try {
        const added = await writeSeen(batch);
        addedSince += added;
        if (added && (!checked || addedSince >= checkEvery)) {
          checked = true;
          addedSince = 0;
          // Nothing waits for it: past the limit it takes seconds (#99).
          void trim(limit).catch(() => undefined);
        }
      } catch {
        // The storage refused: what was noted is seen again, and noted, on a change.
        for (const id of batch.keys()) noted.delete(id);
      } finally {
        writing = null;
        if (pending.size) schedule();
      }
    })();
    return writing;
  };

  function schedule() {
    if (timer !== undefined || writing) return;
    timer = setTimeout(
      () => {
        timer = undefined;
        if (pending.size) void run();
      },
      Math.max(0, last + every - Date.now()),
    );
  }

  return {
    note(id, { liked, retweeted }) {
      const state = `${liked}/${retweeted}`;
      if (noted.get(id) === state) return;
      noted.set(id, state);
      pending.set(id, { liked, retweeted });
      schedule();
    },
    async flush() {
      while (writing) await writing;
      clearTimeout(timer);
      timer = undefined;
      if (pending.size) await run();
    },
  };
}
