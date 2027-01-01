// A hidden tab's page at full speed, for as long as a job needs it (#99).
//
// Firefox slows down a page that is not shown. Measured in Firefox 162 in a
// tab that the extension hid: a timer comes once a second at most, and the
// frames come ever further apart (a hidden page's refresh driver doubles the
// time between two after each), with what Firefox does in a frame: a
// `ResizeObserver`'s word and the end of a transition. A page that measures
// what it draws before it shows it, as one built on React Native Web does,
// takes seconds for each menu there.
//
// A worker's timers are not slowed down. So while a job is under way, a
// worker of the page's own ticks for it, and with each tick the page's
// timers that are due, its frames, and what its `ResizeObserver`s have to
// say come, each in a task of its own, as the browser would have them come.
//
// - It is for the tab the extension made alone: `speedOf` is given that
//   tab, and the script does nothing in a page that is shown, or of another
//   origin than the job's. Once the owner shows the page, it is the page's
//   own again.
// - It is put into the page's world as Firefox says that the tab is loading
//   the page (`injectImmediately`): on Twitter, before its page drew the post
//   (160 to 170 ms after the tab was sent there). A script in the page's own
//   HTML may run before it. It speeds up what the page asks for from then on.
// - Everything the page asks for is asked of the browser as well, and the
//   ids are the browser's: where the ticks stop, or never come as the page's
//   content security policy refuses the worker, each timer and frame comes by
//   the browser's own, as if nothing was there.
// - The page sees little of it: `document.hidden` stays what it is, and each
//   function is a proxy of the browser's own, with its name, its length and
//   its `[native code]`. An error in a callback is the page's, uncaught, as it
//   would be.
// - Nothing of the extension's is reachable through it. It is switched on
//   and off by an event on the document, whose name is made up for each tab
//   and sent from the extension's own world, which the page's code is not
//   asked about: the page cannot list who listens for what, and hears of no
//   event whose name it does not know. What the script hears is that alone,
//   and all it says is that it heard, and whether its worker ever ticked.
//
// Left to Firefox: an `IntersectionObserver`, a transition, an idle callback.
// Nothing shows that a page's menus wait for them.
import { type Browser, browser } from "wxt/browser";

/** How often the worker ticks, in ms: as often as a frame comes in a page that is shown. */
export const TICK = 16;

/** What has the pages of one tab run at full speed, and lets them go again. */
export type Speed = {
  /**
   * Have the tab's page run at full speed, where it is one of `origin`, and
   * each page of `origin` that loads there, until `stop`. Nothing need wait for
   * it: where it cannot be done, a page runs as Firefox has it. Answers whether
   * the page that is there now has run at full speed before, and does again.
   */
  go(origin: string): Promise<boolean>;
  /** Leave the page to Firefox again, and each that loads in the tab. */
  stop(): Promise<void>;
};

/** The full speed of the tab `tabId`, which the extension made and hid. */
export function speedOf(tabId: number): Speed {
  /** The name of the event that switches the tab's page, which nothing else knows. */
  const name = `tk-${crypto.randomUUID()}`;
  /** The origin whose pages run at full speed now. */
  let fast: string | null = null;
  /** Whether a load has begun whose page is not there yet: it has no script of this. */
  let coming = false;

  const begin = async (origin: string, anew: boolean) => {
    try {
      // A page that changes its address as it loads has the script already.
      if (!anew && (await turn(tabId, `${name}-on`, origin))) return;
      if (fast !== origin) return;
      await browser.scripting.executeScript({
        target: { tabId },
        world: "MAIN",
        injectImmediately: true,
        func: drive,
        args: [name, origin, TICK],
      });
      // Stopped while it was on its way.
      if (fast !== origin) await turn(tabId, `${name}-off`, origin);
    } catch {
      // No page the extension may run in, or the tab is gone.
    }
  };
  const loading = (id: number, change: Browser.tabs.OnUpdatedInfo) => {
    if (id !== tabId || change.status !== "loading" || !fast) return;
    // A load says so twice: as it begins, and with the address once the page is there.
    const anew = coming;
    coming = !change.url;
    if (change.url && URL.parse(change.url)?.origin === fast) void begin(fast, anew);
  };

  return {
    async go(origin) {
      fast = origin;
      coming = false;
      if (!browser.tabs.onUpdated.hasListener(loading))
        browser.tabs.onUpdated.addListener(loading);
      try {
        // The page a job before this one worked in has the script still.
        return (
          (await turn(tabId, `${name}-on`, origin)) &&
          (await turn(tabId, `${name}-ticked`, origin))
        );
      } catch {
        return false;
      }
    },
    async stop() {
      const origin = fast;
      fast = null;
      browser.tabs.onUpdated.removeListener(loading);
      if (origin) await turn(tabId, `${name}-off`, origin).catch(() => undefined);
    },
  };
}

/**
 * Send the script in the page of `origin` the event `type`, from the
 * extension's own world: whether it is there, and heard it.
 */
async function turn(tabId: number, type: string, origin: string): Promise<boolean> {
  const [heard] = await browser.scripting.executeScript({
    target: { tabId },
    injectImmediately: true,
    func: (name: string, at: string) =>
      location.origin === at &&
      !document.dispatchEvent(new Event(name, { cancelable: true })),
    args: [type, origin],
  });
  return heard?.result === true;
}

/**
 * The script in the page's world: it has the page's timers, frames and
 * `ResizeObserver`s driven by a worker's ticks, from now until it hears
 * `<name>-off`, and again from `<name>-on`; `<name>-ticked` asks whether the
 * worker ever did. It is put into the page as its own source: it reaches
 * nothing outside itself.
 */
export function drive(name: string, origin: string, tick: number): void {
  // Only the page it is meant for, and only while nobody sees it.
  if (location.origin !== origin || !document.hidden) return;

  /** Something the page asked for: when it is due, and whether its turn is on its way. */
  type Asked = { due: number; queued: boolean; run: (now: number) => void };
  const timers = new Map<number, Asked>();
  const frames = new Map<number, Asked>();
  const cancelFrame = window.cancelAnimationFrame.bind(window);
  const cancelTimer = window.clearTimeout.bind(window);
  const clock = performance.now.bind(performance);
  const makeUrl = URL.createObjectURL.bind(URL);
  const dropUrl = URL.revokeObjectURL.bind(URL);
  const { Worker, Blob } = window;
  let worker: Worker | null = null;
  let last = 0;

  // Each turn is a task of its own, as the browser gives each one: what a
  // callback left for a microtask runs before the next, and its error is the page's.
  const turns: (() => void)[] = [];
  const channel = new MessageChannel();
  channel.port1.onmessage = () => turns.shift()?.();
  const soon = (go: () => void) => {
    turns.push(go);
    channel.port2.postMessage(null);
  };

  /** Give what is due in `all` its turn, unless it was taken back, or the ticks stopped, meanwhile. */
  const give = (all: Map<number, Asked>, now: number) => {
    const due = [...all].filter(([, asked]) => !asked.queued && asked.due <= now);
    for (const [id, asked] of due.sort(([, a], [, b]) => a.due - b.due)) {
      asked.queued = true;
      soon(() => {
        asked.queued = false;
        if (worker && all.get(id) === asked) asked.run(now);
      });
    }
  };

  const onTick = () => {
    const now = clock();
    // Ticks that waited while the page was busy come at once: one is enough.
    if (now - last < tick / 2) return;
    last = now;
    give(timers, now);
    give(frames, now);
    soon(() => {
      if (worker) sayLayouts();
    });
  };

  const stop = () => {
    worker?.terminate();
    worker = null;
  };
  const start = () => {
    if (worker || !document.hidden) return;
    const url = makeUrl(
      new Blob([`setInterval(() => postMessage(0), ${tick})`], {
        type: "text/javascript",
      }),
    );
    try {
      worker = new Worker(url);
      worker.onmessage = onTick;
      // The page's policy refuses it: the browser's own timers go on.
      worker.onerror = (event) => {
        event.preventDefault();
        stop();
      };
    } catch {
      worker = null;
    }
    // The worker has read it, or never will.
    setNative(() => dropUrl(url), 10_000);
  };

  /** Put `apply` in place of a function of `holder`, as a proxy of the browser's own. */
  const replace = <T extends object>(
    holder: T,
    key: keyof T & string,
    apply: (native: () => unknown, self: unknown, args: unknown[]) => unknown,
  ) => {
    holder[key] = new Proxy(holder[key] as object, {
      apply: (native, self, args) => apply(native as () => unknown, self, args),
    }) as T[typeof key];
  };

  const setNative = window.setTimeout.bind(window);
  for (const [key, again] of [
    ["setTimeout", false],
    ["setInterval", true],
  ] as const)
    replace(window, key, (native, self, args) => {
      const [handler, delay, ...rest] = args;
      // Code in words is the browser's, and so is what it refuses.
      if (typeof handler !== "function") return Reflect.apply(native, self, args);
      // As the browser reads a delay: a whole number of 32 bits, none below 0.
      const wait = Math.max(again ? 4 : 0, Number(delay) | 0);
      const asked: Asked = {
        due: clock() + wait,
        queued: false,
        run: (now) => {
          if (again) asked.due = Math.max(now, asked.due + wait);
          else {
            timers.delete(id);
            cancelTimer(id);
          }
          Reflect.apply(handler, window, rest);
        },
      };
      const byBrowser = () => {
        const now = clock();
        // An interval's turn that a tick gave it already.
        if (again && worker && now < asked.due) return;
        asked.run(now);
      };
      const id = Reflect.apply(native, self, [
        byBrowser,
        delay,
      ] as unknown as []) as number;
      timers.set(id, asked);
      return id;
    });
  for (const key of ["clearTimeout", "clearInterval"] as const)
    replace(window, key, (native, self, args) => {
      timers.delete(Number(args[0]));
      return Reflect.apply(native, self, args as []);
    });

  replace(window, "requestAnimationFrame", (native, self, args) => {
    const [callback] = args;
    if (typeof callback !== "function") return Reflect.apply(native, self, args as []);
    const asked: Asked = {
      due: 0,
      queued: false,
      run: (now) => {
        frames.delete(id);
        cancelFrame(id);
        Reflect.apply(callback, undefined, [now]);
      },
    };
    const byBrowser = (now: number) => asked.run(now);
    const id = Reflect.apply(native, self, [byBrowser] as unknown as []) as number;
    frames.set(id, asked);
    return id;
  });
  replace(window, "cancelAnimationFrame", (native, self, args) => {
    frames.delete(Number(args[0]));
    return Reflect.apply(native, self, args as []);
  });

  /** The size of an element as it was last told: of its content, and of its border box. */
  type Size = { content: [number, number]; border: [number, number] };
  /** What each observer observes, with the size last told of it, and by which box it goes. */
  type Watching = Map<Element, { box: keyof Size; told: Size | null }>;
  type Mine = { callback: ResizeObserverCallback; watching: Watching };
  /** Every observer the page made since, and those that observe something now. */
  const known = new WeakMap<ResizeObserver, Mine>();
  const observers = new Map<ResizeObserver, Mine>();

  /** Whether two sizes are the same, but for how each was rounded. */
  const same = (a: [number, number], b: [number, number]) =>
    Math.abs(a[0] - b[0]) < 0.1 && Math.abs(a[1] - b[1]) < 0.1;

  /** An element's size now, as the browser would tell it, and where its content begins. */
  const sizeOf = (element: Element): Size & { left: number; top: number } => {
    // Not drawn: no size, whatever its style says.
    if (!element.getClientRects().length)
      return { content: [0, 0], border: [0, 0], left: 0, top: 0 };
    const style = getComputedStyle(element);
    const px = (...values: string[]) =>
      values.reduce((sum, value) => sum + (Number.parseFloat(value) || 0), 0);
    const width = px(style.width);
    const height = px(style.height);
    const beside = px(
      style.paddingLeft,
      style.paddingRight,
      style.borderLeftWidth,
      style.borderRightWidth,
    );
    const above = px(
      style.paddingTop,
      style.paddingBottom,
      style.borderTopWidth,
      style.borderBottomWidth,
    );
    const whole = style.boxSizing === "border-box";
    return {
      content: whole
        ? [Math.max(0, width - beside), Math.max(0, height - above)]
        : [width, height],
      border: whole ? [width, height] : [width + beside, height + above],
      left: px(style.paddingLeft),
      top: px(style.paddingTop),
    };
  };

  /** What a `ResizeObserver` is told of an element, in the browser's own form. */
  const entryOf = (
    target: Element,
    { content, border, left, top }: ReturnType<typeof sizeOf>,
  ): ResizeObserverEntry => {
    const box = ([inlineSize, blockSize]: [number, number], scale = 1) =>
      Object.freeze([{ inlineSize: inlineSize * scale, blockSize: blockSize * scale }]);
    const fields = {
      target,
      contentRect: new DOMRectReadOnly(left, top, ...content),
      contentBoxSize: box(content),
      borderBoxSize: box(border),
      devicePixelContentBoxSize: box(content, window.devicePixelRatio),
    };
    return Object.create(
      ResizeObserverEntry.prototype,
      Object.fromEntries(
        Object.entries(fields).map(([key, value]) => [
          key,
          { value, enumerable: true },
        ]),
      ),
    ) as ResizeObserverEntry;
  };

  /** Tell each observer of the elements whose size is another than it was told. */
  const sayLayouts = () => {
    for (const [observer, { callback, watching }] of observers) {
      const entries: ResizeObserverEntry[] = [];
      for (const [element, watched] of watching) {
        const now = sizeOf(element);
        const before = watched.told?.[watched.box] ?? [0, 0];
        if (same(now[watched.box], before)) continue;
        watched.told = now;
        entries.push(entryOf(element, now));
      }
      if (entries.length)
        soon(() => Reflect.apply(callback, observer, [entries, observer]));
    }
  };

  window.ResizeObserver = new Proxy(window.ResizeObserver, {
    construct(native, args: unknown[], made) {
      const [callback] = args;
      if (typeof callback !== "function")
        return Reflect.construct(native, args, made) as ResizeObserver;
      const watching: Watching = new Map();
      // What the browser tells, without what was told already.
      const byBrowser = (entries: ResizeObserverEntry[], self: ResizeObserver) => {
        const news = entries.filter((entry) => {
          const watched = watching.get(entry.target);
          if (!watched) return true;
          const { contentRect, borderBoxSize } = entry;
          const border = borderBoxSize[0];
          const now: Size = {
            content: [contentRect.width, contentRect.height],
            border: [border?.inlineSize ?? 0, border?.blockSize ?? 0],
          };
          const old =
            !!watched.told && same(now[watched.box], watched.told[watched.box]);
          watched.told = now;
          return !old;
        });
        if (news.length) Reflect.apply(callback, self, [news, self]);
      };
      const observer = Reflect.construct(native, [byBrowser], made) as ResizeObserver;
      known.set(observer, {
        callback: callback as unknown as ResizeObserverCallback,
        watching,
      });
      return observer;
    },
  });
  const { prototype } = window.ResizeObserver;
  replace(prototype, "observe", (native, self, args) => {
    Reflect.apply(native, self, args as []);
    const observer = self as ResizeObserver;
    const mine = known.get(observer);
    const [element, options] = args as [Element, ResizeObserverOptions?];
    // A shape in a drawing has a size of another kind, which is left to the browser.
    if (!mine || (element instanceof SVGElement && element.ownerSVGElement)) return;
    const box = options?.box === "border-box" ? "border" : "content";
    mine.watching.set(element, { box, told: null });
    observers.set(observer, mine);
  });
  replace(prototype, "unobserve", (native, self, args) => {
    Reflect.apply(native, self, args as []);
    const mine = known.get(self as ResizeObserver);
    mine?.watching.delete(args[0] as Element);
    if (!mine?.watching.size) observers.delete(self as ResizeObserver);
  });
  replace(prototype, "disconnect", (native, self, args) => {
    Reflect.apply(native, self, args as []);
    known.get(self as ResizeObserver)?.watching.clear();
    observers.delete(self as ResizeObserver);
  });

  document.addEventListener(`${name}-on`, (event) => {
    event.preventDefault();
    start();
  });
  document.addEventListener(`${name}-off`, (event) => {
    event.preventDefault();
    stop();
  });
  document.addEventListener(`${name}-ticked`, (event) => {
    if (last) event.preventDefault();
  });
  // Shown, the page is the owner's, and as fast as any.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) stop();
  });
  start();
}
