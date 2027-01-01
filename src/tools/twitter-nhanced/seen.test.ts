import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import {
  countSeen,
  createRecorder,
  forgetSeen,
  getSeen,
  readSeen,
  type Seen,
  trim,
  watchEverySeen,
  watchSeen,
  writeSeen,
} from "./seen";

const A = "1870000000000000001";
const B = "1870000000000000002";
const C = "1870000000000000003";

const key = (id: string) => `twitterNhanced.seen.${id}`;
const kept = () => fakeBrowser.storage.local.get(null);
const sights = (entries: Record<string, { liked: boolean; retweeted: boolean }>) =>
  new Map(Object.entries(entries));

describe("an entry's rule", () => {
  it("takes a post liked, retweeted or both, with the moment it was seen", () => {
    for (const seen of [
      { liked: true, retweeted: false, at: 1 },
      { liked: false, retweeted: true, at: 1_766_400_000_000 },
      { liked: true, retweeted: true, at: 2.5 },
    ])
      expect(readSeen(seen)).toEqual(seen);
    // What else an entry holds is passed over.
    expect(readSeen({ liked: true, retweeted: true, at: 9, by: "hand" })).toEqual({
      liked: true,
      retweeted: true,
      at: 9,
    });
  });

  it("reads anything else as not seen", () => {
    for (const value of [
      null,
      undefined,
      "liked",
      [true, true, 1],
      { liked: false, retweeted: false, at: 1 },
      { liked: "true", retweeted: true, at: 1 },
      { liked: true, at: 1 },
      { liked: true, retweeted: false },
      { liked: true, retweeted: false, at: 0 },
      { liked: true, retweeted: false, at: -5 },
      { liked: true, retweeted: false, at: Number.NaN },
      { liked: true, retweeted: false, at: Number.POSITIVE_INFINITY },
      { liked: true, retweeted: false, at: "1766400000000" },
    ])
      expect(readSeen(value)).toBeNull();
  });
});

describe("what is kept", () => {
  it("is one key per post, liked, retweeted or both, with when it was seen", async () => {
    await writeSeen(
      sights({
        [A]: { liked: true, retweeted: false },
        [B]: { liked: false, retweeted: true },
        [C]: { liked: true, retweeted: true },
      }),
      1_000,
    );

    expect(await kept()).toEqual({
      [key(A)]: { liked: true, retweeted: false, at: 1_000 },
      [key(B)]: { liked: false, retweeted: true, at: 1_000 },
      [key(C)]: { liked: true, retweeted: true, at: 1_000 },
    });
    expect(await getSeen(C)).toEqual({ liked: true, retweeted: true, at: 1_000 });
  });

  it("takes a post seen with neither out, and leaves the others", async () => {
    await writeSeen(
      sights({
        [A]: { liked: true, retweeted: true },
        [B]: { liked: true, retweeted: false },
      }),
      1_000,
    );

    await writeSeen(sights({ [A]: { liked: false, retweeted: false } }), 2_000);

    expect(await kept()).toEqual({
      [key(B)]: { liked: true, retweeted: false, at: 1_000 },
    });
    expect(await getSeen(A)).toBeNull();
  });

  it("is written only where it changed, keeping when it was first seen so", async () => {
    await writeSeen(sights({ [A]: { liked: true, retweeted: false } }), 1_000);
    const set = vi.spyOn(fakeBrowser.storage.local, "set");

    const again = await writeSeen(
      sights({
        [A]: { liked: true, retweeted: false },
        // Neither, and nothing kept: nothing to take out.
        [B]: { liked: false, retweeted: false },
      }),
      2_000,
    );

    expect(again).toBe(0);
    expect(set).not.toHaveBeenCalled();
    expect(await getSeen(A)).toEqual({ liked: true, retweeted: false, at: 1_000 });

    expect(
      await writeSeen(sights({ [A]: { liked: true, retweeted: true } }), 3_000),
    ).toBe(0);
    expect(await getSeen(A)).toEqual({ liked: true, retweeted: true, at: 3_000 });
    expect(
      await writeSeen(sights({ [B]: { liked: true, retweeted: true } }), 4_000),
    ).toBe(1);
  });

  it("reads an entry its rule refuses as not seen, and writes over it", async () => {
    await fakeBrowser.storage.local.set({ [key(A)]: { liked: "yes", at: 1 } });

    expect(await getSeen(A)).toBeNull();
    expect(await writeSeen(sights({ [A]: { liked: true, retweeted: false } }), 5)).toBe(
      1,
    );
    expect(await getSeen(A)).toEqual({ liked: true, retweeted: false, at: 5 });
  });

  it("is read only of a post's id", async () => {
    await fakeBrowser.storage.local.set({
      "twitterNhanced.seen.made_up": { liked: true, retweeted: true, at: 1 },
    });

    expect(await getSeen("made_up")).toBeNull();
  });

  it("is heard of post by post", async () => {
    const heardA: (Seen | null)[] = [];
    const heardB: (Seen | null)[] = [];
    const stops = [
      watchSeen(A, (seen) => heardA.push(seen)),
      watchSeen(B, (seen) => heardB.push(seen)),
    ];

    await writeSeen(sights({ [A]: { liked: true, retweeted: false } }), 1_000);
    await writeSeen(sights({ [A]: { liked: false, retweeted: false } }), 2_000);

    expect(heardA).toEqual([{ liked: true, retweeted: false, at: 1_000 }, null]);
    expect(heardB).toEqual([]);
    for (const stop of stops) stop();
  });
});

describe("a page's recorder", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(1_766_400_000_000);
  });
  afterEach(() => vi.useRealTimers());

  it("writes what it first notes at once, then at most once a second", async () => {
    const set = vi.spyOn(fakeBrowser.storage.local, "set");
    const recorder = createRecorder();

    recorder.note(A, { liked: true, retweeted: false });
    recorder.note(B, { liked: false, retweeted: true });
    await vi.advanceTimersByTimeAsync(0);

    expect(set).toHaveBeenCalledTimes(1);
    expect(await getSeen(A)).toEqual({
      liked: true,
      retweeted: false,
      at: 1_766_400_000_000,
    });

    await vi.advanceTimersByTimeAsync(200);
    recorder.note(A, { liked: true, retweeted: true });
    recorder.note(C, { liked: true, retweeted: false });
    await vi.advanceTimersByTimeAsync(799);
    expect(set).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(set).toHaveBeenCalledTimes(2);
    expect(await getSeen(A)).toEqual({
      liked: true,
      retweeted: true,
      at: 1_766_400_001_000,
    });
    expect(await getSeen(C)).not.toBeNull();
  });

  it("writes nothing where a post is seen as it was seen last, or as it is kept", async () => {
    // Another page of Twitter wrote it down already.
    await writeSeen(sights({ [A]: { liked: true, retweeted: true } }), 1_000);
    const set = vi.spyOn(fakeBrowser.storage.local, "set");
    const get = vi.spyOn(fakeBrowser.storage.local, "get");
    const recorder = createRecorder();

    recorder.note(A, { liked: true, retweeted: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(get).toHaveBeenCalledTimes(1);
    expect(set).not.toHaveBeenCalled();

    // Twitter draws the post again as the page scrolls: it is noted once.
    for (let at = 0; at < 5; at += 1) {
      recorder.note(A, { liked: true, retweeted: true });
      await vi.advanceTimersByTimeAsync(1_000);
    }
    expect(get).toHaveBeenCalledTimes(1);
    expect(await getSeen(A)).toEqual({ liked: true, retweeted: true, at: 1_000 });
  });

  it("writes a like given by hand within the second, and a post seen with neither takes it out", async () => {
    const recorder = createRecorder();
    recorder.note(A, { liked: false, retweeted: false });
    await vi.advanceTimersByTimeAsync(0);

    recorder.note(A, { liked: true, retweeted: false });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await getSeen(A)).toMatchObject({ liked: true, retweeted: false });

    recorder.note(A, { liked: false, retweeted: false });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await kept()).toEqual({});
  });

  it("writes what it noted at once when it is flushed, after the write under way", async () => {
    const recorder = createRecorder();
    recorder.note(A, { liked: true, retweeted: false });
    await vi.advanceTimersByTimeAsync(0);

    recorder.note(A, { liked: true, retweeted: true });
    await recorder.flush();

    expect(await getSeen(A)).toMatchObject({ liked: true, retweeted: true });
  });
});

describe("the bound", () => {
  /** How often the record is looked at, in ms, as the check goes on beside the writes. */
  const QUICK = { interval: 5 };
  /** Posts kept as another page wrote them, each seen at its moment. */
  const keepAt = (moments: Record<string, number>) =>
    fakeBrowser.storage.local.set(
      Object.fromEntries(
        Object.entries(moments).map(([id, at]) => [
          key(id),
          { liked: true, retweeted: true, at },
        ]),
      ),
    );

  it("keeps the posts seen last, at most the limit, and none the rule refuses", async () => {
    await keepAt({ "11": 5, "12": 1, "13": 4, "14": 2, "15": 3 });
    await fakeBrowser.storage.local.set({
      [key("16")]: { liked: true },
      "twitterNhanced.linkHost": "fixupx.com",
    });

    await trim(3);

    expect(Object.keys(await kept()).toSorted()).toEqual([
      "twitterNhanced.linkHost",
      key("11"),
      key("13"),
      key("15"),
    ]);
  });

  it("reads no entry while there are no more than the limit, and makes some room once there are", async () => {
    const all = Object.fromEntries(
      Array.from({ length: 41 }, (_, at) => [String(100 + at), at + 1]),
    );
    const { 140: last, ...most } = all;
    await keepAt(most);
    const get = vi.spyOn(fakeBrowser.storage.local, "get");

    await trim(40);
    expect(get).not.toHaveBeenCalled();
    expect(Object.keys(await kept())).toHaveLength(40);

    await keepAt({ "140": last ?? 0 });
    await trim(40);
    const left = Object.keys(await kept()).toSorted();
    expect(left).toHaveLength(38);
    expect(left[0]).toBe(key("103"));
  });

  it("reads the record's values alone, never another tool's, as it runs in Twitter's page", async () => {
    await keepAt({ "31": 1, "32": 2, "33": 3 });
    await fakeBrowser.storage.local.set({
      "mediaToolkit.token": "a token of the app",
      "ehNhanced.transmission": { password: "a password of transmission" },
    });
    const get = vi.spyOn(fakeBrowser.storage.local, "get");

    await trim(2);
    expect(await countSeen()).toBe(2);

    const asked = get.mock.calls.map(([keys]) => keys);
    expect(asked.length).toBeGreaterThan(0);
    for (const keys of asked) {
      expect(Array.isArray(keys)).toBe(true);
      for (const name of keys as string[]) expect(name.startsWith(key(""))).toBe(true);
    }
  });

  it("is checked once a page writes down its first new post, and after each so many more", async () => {
    await keepAt({ "21": 1, "22": 2, "23": 3 });
    const recorder = createRecorder({ limit: 2, checkEvery: 2 });
    const remembered = async () =>
      Object.keys(await kept())
        .map((name) => name.slice(key("").length))
        .toSorted();

    // Seen as it is kept: nothing new, nothing checked.
    recorder.note("23", { liked: true, retweeted: true });
    await recorder.flush();
    expect(await remembered()).toEqual(["21", "22", "23"]);

    recorder.note(A, { liked: true, retweeted: false });
    await recorder.flush();
    await expect.poll(remembered, QUICK).toEqual([A, "23"]);

    recorder.note(B, { liked: true, retweeted: false });
    await recorder.flush();
    expect(await remembered()).toEqual([A, B, "23"]);

    recorder.note(C, { liked: true, retweeted: false });
    await recorder.flush();
    await expect.poll(remembered, QUICK).toHaveLength(2);
    expect(await remembered()).not.toContain("23");
  });

  it("is waited for by nothing: it takes seconds once there are more than the limit", async () => {
    const getKeys = vi
      .spyOn(promised.storage.local, "getKeys")
      .mockReturnValue(new Promise(() => undefined));
    const recorder = createRecorder();

    recorder.note(A, { liked: true, retweeted: false });
    await recorder.flush();
    expect(getKeys).toHaveBeenCalledOnce();
    expect(await getSeen(A)).toMatchObject({ liked: true, retweeted: false });

    recorder.note(A, { liked: true, retweeted: true });
    await recorder.flush();
    expect(await getSeen(A)).toMatchObject({ liked: true, retweeted: true });
  });
});

describe("forgetting", () => {
  it("takes every post out, and nothing else", async () => {
    await writeSeen(
      sights({
        [A]: { liked: true, retweeted: true },
        [B]: { liked: true, retweeted: false },
      }),
    );
    await fakeBrowser.storage.local.set({
      [key("not a post")]: 1,
      "twitterNhanced.follow": false,
      "danbooruNhanced.sound": true,
    });
    expect(await countSeen()).toBe(2);

    await forgetSeen();

    expect(await kept()).toEqual({
      "twitterNhanced.follow": false,
      "danbooruNhanced.sound": true,
    });
    expect(await countSeen()).toBe(0);
  });

  it("is heard of, as every change of what is remembered", async () => {
    const heard = vi.fn();
    const stop = watchEverySeen(heard);

    await writeSeen(sights({ [A]: { liked: true, retweeted: true } }));
    await fakeBrowser.storage.local.set({ "twitterNhanced.follow": false });
    await forgetSeen();

    expect(heard).toHaveBeenCalledTimes(2);
    stop();
  });
});
