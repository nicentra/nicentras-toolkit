import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import {
  createRecorder,
  forgetSeen,
  getVisit,
  LOOKED_EVERY,
  readSeen,
  readVisit,
  trim,
  type Visit,
  VISIT_GOES_ON,
  visitAt,
  WRITE_EVERY,
} from "./seen";

const NOW = new Date(2027, 0, 1, 21, 40).getTime();
const VISIT: Visit = { began: NOW, last: NOW, before: null };
const KEY = "pixivNhanced.feed.seen.";

const all = () => fakeBrowser.storage.local.get(null);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a visit", () => {
  it("goes on within the hour since the feed was last looked at, and not after it", () => {
    const first = visitAt(null, NOW);
    expect(first).toEqual(VISIT);

    const on = visitAt(first, NOW + VISIT_GOES_ON - 1);
    expect(on).toEqual({ ...VISIT, last: NOW + VISIT_GOES_ON - 1 });
    // From the last look, not from the beginning.
    const further = visitAt(on, on.last + VISIT_GOES_ON - 1);
    expect(further.began).toBe(NOW);

    const next = further.last + VISIT_GOES_ON;
    expect(visitAt(further, next)).toEqual({
      began: next,
      last: next,
      before: further.last,
    });
  });
});

describe("what is kept", () => {
  it.each([undefined, null, "1", 0, -1, Number.NaN, Number.POSITIVE_INFINITY, {}])(
    "reads %s of a work as not seen",
    (value) => {
      expect(readSeen(value)).toBeNull();
    },
  );

  it.each([
    null,
    "visit",
    [],
    {},
    { began: 1, last: 2 },
    { began: "1", last: 2, before: null },
    { began: 1, last: 0, before: null },
    { began: 5, last: 4, before: null },
    { began: 5, last: 6, before: 7 },
  ])("reads %j as no visit", (value) => {
    expect(readVisit(value)).toBeNull();
  });

  it("reads a visit, without what it does not know", () => {
    expect(readVisit({ began: 5, last: 6, before: 3, more: 1 })).toEqual({
      began: 5,
      last: 6,
      before: 3,
    });
  });
});

describe("the recorder", () => {
  it("writes at once, and then at most once a second", async () => {
    const recorder = createRecorder();
    const set = vi.spyOn(fakeBrowser.storage.local, "set");
    recorder.look(VISIT);
    recorder.see("9101", NOW);
    await vi.advanceTimersByTimeAsync(0);
    expect(await all()).toEqual({
      "pixivNhanced.feed.visit": VISIT,
      [`${KEY}9101`]: NOW,
    });

    set.mockClear();
    recorder.see("9102", NOW);
    recorder.see("9103", NOW);
    await vi.advanceTimersByTimeAsync(WRITE_EVERY - 1);
    expect(set).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await all()).toMatchObject({ [`${KEY}9102`]: NOW, [`${KEY}9103`]: NOW });
    expect(set).toHaveBeenCalledOnce();
  });

  it("asks the storage at once as the page is left, which is gone before an answer comes", () => {
    const set = vi.spyOn(fakeBrowser.storage.local, "set");
    const recorder = createRecorder();
    recorder.look(VISIT);
    recorder.see("9101", NOW);
    void recorder.flush();

    expect(set).toHaveBeenCalledExactlyOnceWith({
      "pixivNhanced.feed.visit": VISIT,
      [`${KEY}9101`]: NOW,
    });
  });

  it("writes the last look each minute, and as the page is left", async () => {
    const recorder = createRecorder();
    recorder.look(VISIT);
    await recorder.flush();

    recorder.look({ ...VISIT, last: NOW + LOOKED_EVERY - 1 });
    await vi.advanceTimersByTimeAsync(WRITE_EVERY * 2);
    expect(await getVisit()).toEqual(VISIT);
    recorder.look({ ...VISIT, last: NOW + LOOKED_EVERY });
    await vi.advanceTimersByTimeAsync(WRITE_EVERY * 2);
    expect((await getVisit())?.last).toBe(NOW + LOOKED_EVERY);

    recorder.look({ ...VISIT, last: NOW + LOOKED_EVERY + 5 });
    await recorder.flush();
    expect((await getVisit())?.last).toBe(NOW + LOOKED_EVERY + 5);
  });

  it("does not write over a visit that another tab began since", async () => {
    const newer = { began: NOW + 9, last: NOW + 9, before: NOW };
    await fakeBrowser.storage.local.set({ "pixivNhanced.feed.visit": newer });
    const recorder = createRecorder();
    recorder.look(VISIT);
    recorder.adopt(newer);
    await recorder.flush();

    expect(await getVisit()).toEqual(newer);
  });

  it("writes nothing of what was dropped", async () => {
    const recorder = createRecorder();
    recorder.look(VISIT);
    recorder.see("9101", NOW);
    recorder.drop();
    await recorder.flush();
    await vi.advanceTimersByTimeAsync(WRITE_EVERY * 2);

    expect(await all()).toEqual({});
  });

  it("tries again what the storage refused, with what comes next", async () => {
    const recorder = createRecorder();
    vi.spyOn(fakeBrowser.storage.local, "set").mockRejectedValueOnce(new Error("full"));
    recorder.look(VISIT);
    recorder.see("9101", NOW);
    await recorder.flush();
    expect(await all()).toEqual({});

    recorder.see("9102", NOW);
    await recorder.flush();
    expect(await all()).toEqual({
      "pixivNhanced.feed.visit": VISIT,
      [`${KEY}9101`]: NOW,
      [`${KEY}9102`]: NOW,
    });
  });

  it("keeps no more than the limit: those first seen longest ago go", async () => {
    await fakeBrowser.storage.local.set({
      [`${KEY}300`]: 1,
      [`${KEY}100`]: 2,
      [`${KEY}200`]: 3,
    });
    const recorder = createRecorder({ limit: 3 });
    recorder.see("50", NOW);
    await recorder.flush();

    await vi.waitFor(async () =>
      expect(Object.keys(await all())).toEqual([`${KEY}100`, `${KEY}200`, `${KEY}50`]),
    );
  });
});

describe("the record", () => {
  it("is trimmed without reading any other tool's values, and of what does not read", async () => {
    await fakeBrowser.storage.local.set({
      "mediaToolkit.token": "a made up token",
      [`${KEY}1`]: "broken",
      [`${KEY}x`]: 5,
      [`${KEY}2`]: 5,
    });
    const get = vi.spyOn(fakeBrowser.storage.local, "get");
    await trim(2);

    expect(get).toHaveBeenCalled();
    for (const [asked] of get.mock.calls)
      expect(JSON.stringify(asked)).not.toContain("mediaToolkit");
    expect(Object.keys(await all())).toEqual(["mediaToolkit.token", `${KEY}2`]);
  });

  it("is not read while there are no more than the limit, and has some room made once there are", async () => {
    const works = Array.from({ length: 40 }, (_, at) => [`${KEY}${100 + at}`, at + 1]);
    await fakeBrowser.storage.local.set(Object.fromEntries(works));
    const get = vi.spyOn(fakeBrowser.storage.local, "get");
    await trim(40);
    expect(get).not.toHaveBeenCalled();

    await fakeBrowser.storage.local.set({ [`${KEY}140`]: 41 });
    await trim(40);
    const left = Object.keys(await all()).toSorted();
    expect(left).toHaveLength(38);
    expect(left[0]).toBe(`${KEY}103`);
  });

  it("is forgotten whole, and the settings are not", async () => {
    await fakeBrowser.storage.local.set({
      "pixivNhanced.leftOff": true,
      "pixivNhanced.feed.visit": VISIT,
      [`${KEY}2`]: NOW,
    });
    await forgetSeen();
    expect(await all()).toEqual({ "pixivNhanced.leftOff": true });
  });
});
