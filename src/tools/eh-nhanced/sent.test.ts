import { describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { noteSent, readSent, SENT, type Sent } from "./sent";

const key = (gid: string) => `ehNhanced.sent.${gid}`;
const kept = () => fakeBrowser.storage.local.get(null);

describe("an entry's rule", () => {
  it("takes a moment, and passes over what else there is", () => {
    expect(readSent({ at: 1_798_000_000_000 })).toEqual({ at: 1_798_000_000_000 });
    expect(readSent({ at: 5, title: "x" })).toEqual({ at: 5 });
  });

  it.each([
    [null],
    [undefined],
    [1_798_000_000_000],
    [[5]],
    [{}],
    [{ at: 0 }],
    [{ at: -5 }],
    [{ at: Number.NaN }],
    [{ at: Number.POSITIVE_INFINITY }],
    [{ at: "1798000000000" }],
  ])("reads %j as not sent", (value) => {
    expect(readSent(value)).toBeNull();
  });
});

describe("what was sent", () => {
  it("is one key of each gallery, the last time it was sent", async () => {
    await noteSent("1234567", 1_000);
    await noteSent("1300002", 2_000);
    await noteSent("1234567", 3_000);

    expect(await kept()).toEqual({
      [key("1234567")]: { at: 3_000 },
      [key("1300002")]: { at: 2_000 },
    });
  });

  it("is read of the galleries asked for alone, and through the rule", async () => {
    await fakeBrowser.storage.local.set({ [key("3")]: { at: "yesterday" } });
    await noteSent("1", 1_000);
    await noteSent("2", 2_000);

    expect(await SENT.get(["1", "3", "4"])).toEqual(new Map([["1", { at: 1_000 }]]));
  });

  it("is heard of as it changes, a gallery that is forgotten as null, and nothing else kept", async () => {
    const heard: [string, Sent | null][] = [];
    const stop = SENT.watch((changed) => heard.push(...changed));

    await noteSent("1", 1_000);
    await fakeBrowser.storage.local.set({ "ehNhanced.artists": ["someone"] });
    await SENT.forget();
    stop();
    await noteSent("2", 2_000);

    expect(heard).toEqual([
      ["1", { at: 1_000 }],
      ["1", null],
    ]);
  });

  it("is forgotten whole, and nothing else with it", async () => {
    await fakeBrowser.storage.local.set({ "ehNhanced.artists": ["someone"] });
    await noteSent("1", 1_000);
    await noteSent("2", 2_000);
    expect(await SENT.count()).toBe(2);

    await SENT.forget();

    expect(await kept()).toEqual({ "ehNhanced.artists": ["someone"] });
  });
});

describe("the limit", () => {
  /** Keep `count` galleries, the first sent first. */
  async function fill(count: number) {
    await SENT.set(
      new Map(
        Array.from({ length: count }, (_, at) => [String(at + 1), { at: at + 1 }]),
      ),
    );
  }

  it("lets the oldest go once there are more, and some more to make room", async () => {
    await fill(101);

    await SENT.trim(100);

    expect(await SENT.count()).toBe(95);
    expect([...(await SENT.get(["1", "6", "7", "101"])).keys()]).toEqual(["7", "101"]);
  });

  it("reads nothing and lets nothing go up to it", async () => {
    await fill(100);
    const get = vi.spyOn(fakeBrowser.storage.local, "get");

    await SENT.trim(100);

    expect(get).not.toHaveBeenCalled();
    expect(await SENT.count()).toBe(100);
  });

  it("lets go first what its rule refuses", async () => {
    await fill(100);
    await fakeBrowser.storage.local.set({ [key("999")]: "broken" });

    await SENT.trim(100);

    expect(await SENT.count()).toBe(100);
    expect((await SENT.get(["1"])).size).toBe(1);
  });
});
