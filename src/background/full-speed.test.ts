import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { drive, speedOf, TICK } from "./full-speed";

/** The worker of a page, whose ticks the test gives. */
class StandInWorker {
  static all: StandInWorker[] = [];
  /** What the page's policy does with a worker: takes it, throws, or has it fail. */
  static policy: "takes" | "throws" | "fails" = "takes";
  onmessage: (() => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  ended = false;
  constructor() {
    if (StandInWorker.policy === "throws") throw new Error("refused by the policy");
    StandInWorker.all.push(this);
    if (StandInWorker.policy === "fails")
      queueMicrotask(() => this.onerror?.(new Event("error", { cancelable: true })));
  }
  terminate() {
    this.ended = true;
  }
}

/** What the browser's own timers and frames are asked for, which come only as the test says. */
type Own = Map<number, (...args: unknown[]) => void>;
const KEYS = [
  "setTimeout",
  "setInterval",
  "clearTimeout",
  "clearInterval",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "ResizeObserver",
  "Worker",
] as const;
let was: PropertyDescriptor[] = [];
let own: Own;
let now = 0;
let hidden = true;
/** The name of the events that switch the script, another in each test: a script of one before hears nothing. */
let name = "";
let made = 0;

beforeEach(() => {
  name = `tk-made-up-${++made}`;
  was = KEYS.map(
    (key) =>
      Object.getOwnPropertyDescriptor(window, key) ?? {
        value: window[key],
        writable: true,
        configurable: true,
      },
  );
  own = new Map();
  now = 1_000;
  hidden = true;
  let ids = 0;
  const ask = (handler: (...args: unknown[]) => void) => {
    own.set(++ids, handler);
    return ids;
  };
  const drop = (id: number) => void own.delete(id);
  Object.assign(window, {
    setTimeout: ask,
    setInterval: ask,
    clearTimeout: drop,
    clearInterval: drop,
    requestAnimationFrame: ask,
    cancelAnimationFrame: drop,
    Worker: StandInWorker,
  });
  StandInWorker.all = [];
  StandInWorker.policy = "takes";
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
});

afterEach(() => {
  document.dispatchEvent(new Event(`${name}-off`));
  KEYS.forEach((key, index) =>
    Object.defineProperty(window, key, was[index] as PropertyDescriptor),
  );
});

/** A moment for the tasks the script gives its turns in, without a timer. */
async function settled() {
  for (let turn = 0; turn < 10; turn++)
    await new Promise<void>((resolve) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        port1.close();
        resolve();
      };
      port2.postMessage(null);
    });
}

/** Let `ms` go by, and have the worker tick once then. */
async function tick(ms: number = TICK) {
  now += ms;
  for (const worker of StandInWorker.all) if (!worker.ended) worker.onmessage?.();
  await settled();
}

/** The browser's own timer or frame `id` comes. */
function comesByItself(id: number, ...args: unknown[]) {
  const handler = own.get(id);
  own.delete(id);
  handler?.(...args);
}

const go = () => drive(name, location.origin, TICK);

describe("a hidden page at full speed", () => {
  it("has each timer come with the tick it is due at, once, with what it was given", async () => {
    go();
    const heard = vi.fn();
    const soon = window.setTimeout(heard, 0, "soon", 1);
    window.setTimeout(heard, 100, "later");

    await tick();
    expect(heard.mock.calls).toEqual([["soon", 1]]);
    // The browser's own is taken back.
    expect(own.has(soon)).toBe(false);

    await tick(50);
    expect(heard).toHaveBeenCalledOnce();
    await tick(50);
    expect(heard.mock.calls).toEqual([["soon", 1], ["later"]]);
    await tick(500);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("has an interval come again and again, and never twice where the browser's own comes too", async () => {
    go();
    const heard = vi.fn();
    const id = window.setInterval(heard, 100);

    await tick(100);
    await tick(100);
    expect(heard).toHaveBeenCalledTimes(2);
    own.get(id)?.();
    expect(heard).toHaveBeenCalledTimes(2);

    window.clearInterval(id);
    await tick(200);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("has frames come with each tick, all of one at one moment", async () => {
    go();
    const times: number[] = [];
    window.requestAnimationFrame((at) => {
      times.push(at);
      window.requestAnimationFrame((next) => times.push(next));
    });
    window.requestAnimationFrame((at) => times.push(at));

    await tick();
    expect(times).toEqual([1_016, 1_016]);
    await tick();
    expect(times).toEqual([1_016, 1_016, 1_032]);
  });

  it("has nothing come that the page took back, in the same tick too", async () => {
    go();
    const heard = vi.fn();
    window.clearTimeout(window.setTimeout(heard, 0));
    window.cancelAnimationFrame(window.requestAnimationFrame(heard));
    const ids: number[] = [];
    window.setTimeout(() => window.clearTimeout(ids[0]), 0);
    ids.push(window.setTimeout(heard, 0));

    await tick();
    expect(heard).not.toHaveBeenCalled();
  });

  it("gives each its own task: what one leaves for a microtask runs before the next", async () => {
    go();
    const said: string[] = [];
    window.setTimeout(() => {
      said.push("first");
      void Promise.resolve().then(() => said.push("its microtask"));
    }, 0);
    window.setTimeout(() => said.push("second"), 0);

    await tick();
    expect(said).toEqual(["first", "its microtask", "second"]);
  });

  it("leaves to the browser what was asked for and has not come once it is off, and ticks no more", async () => {
    go();
    const timer = vi.fn();
    const frame = vi.fn();
    const interval = vi.fn();
    const ids = [
      window.setTimeout(timer, 500, "late"),
      window.requestAnimationFrame(frame),
      window.setInterval(interval, 500),
    ];

    document.dispatchEvent(new Event(`${name}-off`));
    await tick(1_000);
    expect(StandInWorker.all.map(({ ended }) => ended)).toEqual([true]);
    expect([timer, frame, interval].flatMap(({ mock }) => mock.calls)).toEqual([]);

    comesByItself(ids[0] ?? 0);
    comesByItself(ids[1] ?? 0, 2_000);
    comesByItself(ids[2] ?? 0);
    expect(timer).toHaveBeenCalledExactlyOnceWith("late");
    expect(frame).toHaveBeenCalledExactlyOnceWith(2_000);
    expect(interval).toHaveBeenCalledOnce();
  });

  it("runs at full speed again for the next job, with what was asked for meanwhile", async () => {
    go();
    document.dispatchEvent(new Event(`${name}-off`));
    const heard = vi.fn();
    window.setTimeout(heard, 0);
    await tick();
    expect(heard).not.toHaveBeenCalled();

    // Cancelled: the extension hears that the script is there.
    const on = new Event(`${name}-on`, { cancelable: true });
    expect(document.dispatchEvent(on)).toBe(false);
    await tick();
    expect(heard).toHaveBeenCalledOnce();
  });

  it("says whether it ever ran at full speed, which a page that refuses the worker did not", async () => {
    const ticked = () =>
      !document.dispatchEvent(new Event(`${name}-ticked`, { cancelable: true }));
    go();
    expect(ticked()).toBe(false);

    await tick();
    expect(ticked()).toBe(true);
    // Between two jobs as well: it did, and will again.
    document.dispatchEvent(new Event(`${name}-off`));
    expect(ticked()).toBe(true);
  });

  it("is the page's own again once it is shown", async () => {
    go();
    const heard = vi.fn();
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    window.setTimeout(heard, 0);

    await tick();
    expect(StandInWorker.all.map(({ ended }) => ended)).toEqual([true]);
    expect(heard).not.toHaveBeenCalled();
  });

  it.each(["throws", "fails"] as const)(
    "runs as the browser has it where the page's policy refuses the worker, which %s",
    async (policy) => {
      StandInWorker.policy = policy;
      go();
      const heard = vi.fn();
      const id = window.setTimeout(heard, 0);
      await tick();
      expect(heard).not.toHaveBeenCalled();

      comesByItself(id);
      expect(heard).toHaveBeenCalledOnce();
    },
  );

  it("touches nothing of a page that is shown, or of another origin", () => {
    const before = KEYS.map((key) => window[key]);

    drive(name, "https://someone-else.example", TICK);
    hidden = false;
    go();

    expect(KEYS.map((key) => window[key])).toEqual(before);
    expect(StandInWorker.all).toEqual([]);
  });

  it("keeps the shape of each function", () => {
    const before = window.setTimeout as (...args: unknown[]) => number;
    Object.defineProperty(before, "name", { value: "setTimeout" });
    go();

    expect(window.setTimeout).not.toBe(before);
    expect(window.setTimeout.name).toBe("setTimeout");
    expect(window.setTimeout).toHaveLength(before.length);
    expect(Function.prototype.toString.call(window.setTimeout)).toContain(
      "[native code]",
    );
  });
});

describe("the full speed of a tab", () => {
  const TAB = 7;
  const SITE = "https://x.com";
  const POST = `${SITE}/i/status/1`;
  type Injected = { world?: string; args?: unknown[]; target: { tabId: number } };

  /** The browser's `executeScript`, in a tab whose page has the script or not. */
  function injections({ there = false, ticked = true } = {}) {
    const all: Injected[] = [];
    vi.spyOn(
      fakeBrowser.scripting as unknown as {
        executeScript: (injection: Injected) => Promise<{ result: unknown }[]>;
      },
      "executeScript",
    ).mockImplementation(async (injection) => {
      all.push(injection);
      if (injection.world === "MAIN") return [{ result: undefined }];
      return [
        { result: String(injection.args?.[0]).endsWith("-ticked") ? ticked : there },
      ];
    });
    return {
      /** How often the script was put into the page's world. */
      put: () => all.filter(({ world }) => world === "MAIN"),
      /** What the page was told. */
      told: () =>
        all
          .filter(({ world }) => world !== "MAIN")
          .map(({ args }) => String(args?.[0]).replace(/^tk-.*-/, "")),
    };
  }
  const says = async (change: Browser.tabs.OnUpdatedInfo, id = TAB) => {
    await fakeBrowser.tabs.onUpdated.trigger(id, change, { id } as Browser.tabs.Tab);
    await settled();
  };

  it("puts the script into the job's page as it begins to load, and into no other", async () => {
    const { put } = injections();
    const speed = speedOf(TAB);
    void speed.go(SITE);

    await says({ status: "loading" });
    await says({ status: "loading", url: POST }, 8);
    await says({ status: "loading", url: "https://www.pixiv.net/artworks/1" });
    await says({ status: "loading", url: "https://x.com.example/i/status/1" });
    expect(put()).toEqual([]);

    await says({ status: "loading" });
    await says({ status: "loading", url: POST });
    await says({ status: "complete", url: POST });
    expect(put()).toEqual([
      expect.objectContaining({
        target: { tabId: TAB },
        injectImmediately: true,
        args: [expect.stringMatching(/^tk-/), SITE, TICK],
      }),
    ]);
    await speed.stop();
  });

  it.each([
    ["has no script of it", { there: false }],
    ["has the script, whose worker never ticked", { there: true, ticked: false }],
  ])("says that a page is not at full speed that %s", async (_, page) => {
    injections(page);
    const speed = speedOf(TAB);

    expect(await speed.go(SITE)).toBe(false);
    await speed.stop();
  });

  it("puts it in once where the page changes its address as it loads", async () => {
    const { put } = injections({ there: true });
    const speed = speedOf(TAB);
    void speed.go(SITE);

    await says({ status: "loading" });
    await says({ status: "loading", url: POST });
    await says({ status: "loading", url: `${SITE}/someone/status/1` });

    expect(put()).toHaveLength(1);
    await speed.stop();
  });

  it("switches the page on for the next job and off after it, and puts nothing into what loads then", async () => {
    const { put, told } = injections({ there: true });
    const speed = speedOf(TAB);

    expect(await speed.go(SITE)).toBe(true);
    await speed.stop();
    await says({ status: "loading" });
    await says({ status: "loading", url: POST });

    expect(told()).toEqual(["on", "ticked", "off"]);
    expect(put()).toEqual([]);
  });
});
