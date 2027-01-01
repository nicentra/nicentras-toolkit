import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { zipOf } from "../../../../test/zip";
import { type Frame, play } from "./ugoira";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const NAMES = ["000000.jpg", "000001.jpg", "000002.jpg"];
const packed = (names = NAMES) =>
  new Blob([zipOf(names.map((name) => [name, new TextEncoder().encode(name)]))]);

/** A ugoira of three frames, and what was drawn of it. */
function playing({
  zip = async () => packed(),
  delays = [60, 100, 40],
  decodeFor = 0,
}: {
  zip?: (url: string, signal: AbortSignal) => Promise<Blob>;
  delays?: number[];
  /** How long a frame takes to decode, in ms. */
  decodeFor?: number;
} = {}) {
  const canvas = document.createElement("canvas");
  const drawn: string[] = [];
  /** The frames that are decoded and not let go of. */
  const held = new Set<string>();
  const onReady = vi.fn<() => void>();
  const onFailed = vi.fn<(why: string) => void>();
  const asked: string[] = [];
  const animation = play<Frame & { name: string }>({
    canvas,
    ugoira: {
      src: "https://i.pximg.net/small.zip",
      originalSrc: null,
      type: "image/jpeg",
      frames: NAMES.map((file, at) => ({ file, delay: delays[at] ?? 0 })),
    },
    url: "https://i.pximg.net/small.zip",
    onReady,
    onFailed,
    onChange: () => undefined,
    zip: (url, signal) => {
      asked.push(url);
      return zip(url, signal);
    },
    decode: async (file) => {
      const name = (await file.text()).slice(0, 6);
      if (decodeFor) await new Promise((resolve) => setTimeout(resolve, decodeFor));
      held.add(name);
      return { name, width: 60, height: 40, close: () => held.delete(name) };
    },
    draw: ({ name }) => drawn.push(name),
  });
  return { animation, canvas, drawn, held, onReady, onFailed, asked };
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Until the first frame is drawn, with the clock where it is. */
async function begun(drawn: readonly string[]) {
  for (let look = 0; look < 1_000 && !drawn.length; look++) await pass(0);
  expect(drawn).toEqual(["000000"]);
}

describe("a ugoira", () => {
  it("shows each frame for its own time, over and over", async () => {
    const { drawn, canvas, onReady } = playing();
    await begun(drawn);
    expect(onReady).toHaveBeenCalledOnce();
    expect([canvas.width, canvas.height]).toEqual([60, 40]);

    await pass(59);
    expect(drawn).toHaveLength(1);
    await pass(1);
    expect(drawn).toEqual(["000000", "000001"]);
    await pass(99);
    expect(drawn).toHaveLength(2);
    await pass(1);
    expect(drawn).toEqual(["000000", "000001", "000002"]);
    await pass(40);
    expect(drawn).toEqual(["000000", "000001", "000002", "000000"]);
  });

  it("holds one frame ahead, and none once it is stopped", async () => {
    const { animation, drawn, held } = playing();
    await begun(drawn);
    await pass(0);
    expect([...held]).toEqual(["000001"]);

    animation.stop();
    await pass(1_000);

    expect(held.size).toBe(0);
    expect(drawn).toHaveLength(1);
  });

  it("stands still while it is paused, and goes on from there", async () => {
    const { animation, drawn } = playing();
    await begun(drawn);

    animation.toggle();
    expect(animation.playing).toBe(false);
    await pass(1_000);
    expect(drawn).toHaveLength(1);

    animation.toggle();
    await pass(1);
    expect(drawn).toEqual(["000000", "000001"]);
  });

  it("does not rush once its frames come late, nor draws one twice as it is played again", async () => {
    const { animation, drawn } = playing({ decodeFor: 300, delays: [60, 60, 60] });
    await pass(310);
    expect(drawn).toHaveLength(1);
    animation.toggle();
    animation.toggle();

    await pass(1_500);

    // One for each 300 ms it takes to decode, and none in a burst.
    expect(drawn.length).toBeGreaterThanOrEqual(4);
    expect(drawn.length).toBeLessThanOrEqual(6);
    expect(drawn.slice(0, 4)).toEqual(["000000", "000001", "000002", "000000"]);
  });

  it("says why it does not play", async () => {
    const refused = playing({ zip: () => Promise.reject(new Error("403")) });
    await vi.waitFor(() =>
      expect(refused.onFailed).toHaveBeenCalledExactlyOnceWith(
        "its file could not be loaded",
      ),
    );
    const short = playing({ zip: async () => packed(NAMES.slice(0, 2)) });
    await vi.waitFor(() =>
      expect(short.onFailed).toHaveBeenCalledExactlyOnceWith(
        "a frame is missing in its file",
      ),
    );
    const none = playing({ zip: async () => new Blob(["no zip"]) });
    await vi.waitFor(() =>
      expect(none.onFailed).toHaveBeenCalledExactlyOnceWith(
        "its file could not be read",
      ),
    );
  });

  it("leaves off its loading once it is stopped, and says nothing of it", async () => {
    let told: AbortSignal | undefined;
    const { animation, onFailed } = playing({
      zip: (_, signal) => {
        told = signal;
        return new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        });
      },
    });

    animation.stop();
    await pass(10);

    expect(told?.aborted).toBe(true);
    expect(onFailed).not.toHaveBeenCalled();
  });
});
