// What Pixiv nHanced remembers of the feed of followed artists (#108), to
// show where the owner left off: each work that was seen there, with the
// visit it was first seen in, and the visit under way, with the end of the
// one before it. Only the tool's part in pixiv's page writes it, and it goes
// nowhere.
//
// A visit goes on as long as the feed was looked at within the last hour
// (`VISIT_GOES_ON`), and is named by the moment it began. A work seen in an
// earlier visit is old; one seen in this one is not, so that a page loaded
// again dims nothing that was new a moment ago. Nothing goes by pixiv's
// numbers growing with time.
//
// One key per work, `local:pixivNhanced.feed.seen.<id>`, as Twitter nHanced's
// record has one per post: a page reads the works it lists alone, writes those
// it sees alone, and two tabs lose nothing of each other's. Each value is read
// through its rule, and one the rule refuses counts as not kept.
import { browser } from "wxt/browser";
import { storage } from "#imports";
import { isWorkId } from "./link";

/** How long after the feed was last looked at the same visit goes on, in ms. */
export const VISIT_GOES_ON = 60 * 60_000;

/**
 * The most works kept: past it, those first seen longest ago go. pixiv's feed
 * ends at 84 pages for a Premium account and at 34 for another (read in its
 * code), of 60 works or so each: 5,040, so that what the feed still lists is
 * hardly ever forgotten. A work is its key and a moment, some 45 bytes: 5,000
 * of them weigh about 220 KB.
 */
export const LIMIT = 5_000;

/** How much room is made once there are more, as a part of the limit: 250 of 5,000. */
const ROOM = 0.05;

/** How many works a page writes down between two checks of `LIMIT`. */
export const CHECK_EVERY = 100;

/** How long a page waits between two writes, in ms. */
export const WRITE_EVERY = 1_000;

/** How far the moment the feed was last looked at may lag behind in the storage, in ms: it is right once the page is left. */
export const LOOKED_EVERY = 60_000;

/** A visit of the feed, each moment in ms since the epoch. */
export type Visit = {
  /** When it began, which names it. */
  began: number;
  /** When the feed was last looked at in it. */
  last: number;
  /** The end of the visit before it, or null where it is the first. */
  before: number | null;
};

/** The keys' common start, without the storage area. */
const PREFIX = "pixivNhanced.feed.";
const SEEN = `${PREFIX}seen.`;
const VISIT = `${PREFIX}visit`;

const keyOf = (id: string) => `local:${SEEN}${id}` as const;

const isMoment = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

/** A work's kept value, by its rule: when the visit it was first seen in began. Anything else is null: not seen. */
export const readSeen = (value: unknown): number | null =>
  isMoment(value) ? value : null;

/** The kept visit, by its rule: its moments, one not before the other. Anything else is null: no visit. */
export function readVisit(value: unknown): Visit | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { began, last, before } = value as Record<string, unknown>;
  if (!isMoment(began) || !isMoment(last)) return null;
  if (before !== null && !isMoment(before)) return null;
  return last < began || (before !== null && before > began)
    ? null
    : { began, last, before };
}

/** The visit that a look at the feed at `now` is part of: the one kept, or a new one. */
export function visitAt(kept: Visit | null, now: number): Visit {
  if (kept && now - kept.last < VISIT_GOES_ON)
    return { ...kept, last: Math.max(now, kept.began) };
  return { began: now, last: now, before: kept?.last ?? null };
}

/** The visit as it is kept now. */
export const getVisit = async (): Promise<Visit | null> =>
  readVisit(await storage.getItem(`local:${VISIT}`));

/** The visit each of the works `ids` was first seen in, or null for one not seen. */
export async function getSeen(
  ids: readonly string[],
): Promise<Map<string, number | null>> {
  const kept = await storage.getItems(ids.map(keyOf));
  return new Map(ids.map((id, at) => [id, readSeen(kept[at]?.value)]));
}

/** What changed of what is kept: the works, and the visit where it did. */
export type Change = {
  seen: Map<string, number | null>;
  visit?: Visit | null;
};

/** Hear of each change of what is kept, in any tab or on the options page. Gives back what stops it. */
export function watchRecord(heard: (change: Change) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>) => {
    const change: Change = { seen: new Map() };
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (key === VISIT) change.visit = readVisit(newValue);
      else if (key.startsWith(SEEN))
        change.seen.set(key.slice(SEEN.length), readSeen(newValue));
    }
    if (change.seen.size || "visit" in change) heard(change);
  };
  browser.storage.local.onChanged.addListener(listener);
  return () => browser.storage.local.onChanged.removeListener(listener);
}

/** Every work's key, without the area. */
const everyKey = async () =>
  (await browser.storage.local.getKeys()).filter((key) => key.startsWith(SEEN));

/**
 * Every work kept, by its key without the area, with what the rule reads of
 * it. The keys are listed first and the record's values alone are read: this
 * runs in pixiv's page, which never holds another tool's values.
 */
async function everyWork(): Promise<{ key: string; seen: number | null }[]> {
  const keys = await everyKey();
  if (!keys.length) return [];
  const values: Record<string, unknown> = await browser.storage.local.get(keys);
  return Object.entries(values).map(([key, value]) => ({
    key,
    seen: isWorkId(key.slice(SEEN.length)) ? readSeen(value) : null,
  }));
}

/** How many works are remembered. */
export const countSeen = async (): Promise<number> =>
  (await everyWork()).filter(({ seen }) => seen !== null).length;

/** Forget every work, and the visits. */
export async function forgetSeen(): Promise<void> {
  const keys = (await browser.storage.local.getKeys()).filter((key) =>
    key.startsWith(PREFIX),
  );
  if (keys.length)
    await storage.removeItems(keys.map((key) => `local:${key}` as const));
}

/**
 * Keep at most `limit` works. Past it, every value the rule refuses goes, and
 * those first seen longest ago, some more of them than there are too many
 * (`ROOM`): only then are the works read, which takes longest of a full
 * record, with every write waiting meanwhile, and a full record would
 * otherwise be read anew by each page that writes.
 */
export async function trim(limit = LIMIT): Promise<void> {
  if ((await everyKey()).length <= limit) return;
  const works = await everyWork();
  const gone = works.filter(({ seen }) => seen === null).map(({ key }) => key);
  const kept = works
    .flatMap(({ key, seen }) => (seen === null ? [] : [{ key, seen }]))
    .sort((a, b) => a.seen - b.seen);
  if (kept.length > limit) {
    const left = limit - Math.floor(limit * ROOM);
    gone.push(...kept.slice(0, kept.length - left).map(({ key }) => key));
  }
  if (gone.length)
    await storage.removeItems(gone.map((key) => `local:${key}` as const));
}

/** What a page of the feed writes down with, in batches. */
export type Recorder = {
  /** The feed is looked at, in this visit. */
  look(visit: Visit): void;
  /** This visit is kept already: another tab wrote it. */
  adopt(visit: Visit): void;
  /** The work `id`, which is not kept yet, was seen in the visit that began at `began`. */
  see(id: string, began: number): void;
  /** Write what is noted at once: the page is left. */
  flush(): Promise<void>;
  /** Write nothing of what was noted: it is to be forgotten, or kept no further. */
  drop(): void;
};

/**
 * A page's recorder: it writes at most once every `every` ms, the first at
 * once. It reads nothing before it writes: a page that is left is gone before
 * an answer comes, and only what it has asked for by then is done. So the
 * page says what is kept already, as it reads it and hears of it from other
 * tabs. Once it writes down its first work, and after each `checkEvery` more,
 * it trims what is kept to `limit`.
 */
export function createRecorder({
  every = WRITE_EVERY,
  checkEvery = CHECK_EVERY,
  limit = LIMIT,
}: { every?: number; checkEvery?: number; limit?: number } = {}): Recorder {
  const pending = new Map<string, number>();
  let visit: Visit | null = null;
  /** The visit as it is kept, as far as the page knows. */
  let written: Visit | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = Number.NEGATIVE_INFINITY;
  /** Counts what was dropped: what the storage refused before it is not tried again. */
  let dropped = 0;
  let checked = false;
  let addedSince = 0;

  async function run(): Promise<void> {
    const batch = new Map(pending);
    const mine = dropped;
    const was = written;
    const items: { key: `local:${string}`; value: unknown }[] = [...batch].map(
      ([id, began]) => ({ key: keyOf(id), value: began }),
    );
    if (visit && visit !== written) items.push({ key: `local:${VISIT}`, value: visit });
    pending.clear();
    written = visit;
    last = Date.now();
    try {
      await storage.setItems(items);
      addedSince += batch.size;
      if (!batch.size || (checked && addedSince < checkEvery)) return;
      checked = true;
      addedSince = 0;
      // Nothing waits for it, as a page that is left would.
      void trim(limit).catch(() => undefined);
    } catch {
      // The storage refused: it is tried again with what is noted next.
      if (mine !== dropped) return;
      written = was;
      for (const [id, began] of batch) if (!pending.has(id)) pending.set(id, began);
    }
  }

  /** Whether the visit has to be written by itself: a new one, or one written long ago. */
  const due = () =>
    !!visit &&
    (written?.began !== visit.began || visit.last - written.last >= LOOKED_EVERY);

  function schedule() {
    timer ??= setTimeout(
      () => {
        timer = undefined;
        if (pending.size || due()) void run();
      },
      Math.max(0, last + every - Date.now()),
    );
  }

  return {
    look(now) {
      visit = now;
      if (due()) schedule();
    },
    adopt(now) {
      visit = now;
      written = now;
    },
    see(id, began) {
      pending.set(id, began);
      schedule();
    },
    async flush() {
      clearTimeout(timer);
      timer = undefined;
      if (pending.size || visit?.last !== written?.last) await run();
    },
    drop() {
      dropped += 1;
      pending.clear();
      visit = null;
      written = null;
      clearTimeout(timer);
      timer = undefined;
    },
  };
}
