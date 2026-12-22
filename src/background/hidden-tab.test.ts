import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../test/browser";
import { AWAKE_EVERY } from "./awake";
import { type HiddenJob, IDLE, inHiddenTab } from "./hidden-tab";

const POST = "https://x.com/i/status/1870000000000000001";
const WORK = "https://www.pixiv.net/artworks/9001";
/** How long the stand-in Firefox takes to begin loading a page, in ms. */
const LOADS_IN = 50;

type FirefoxTab = Browser.tabs.Tab & { hidden?: boolean };

/** A job's way in the tab: its page is its address alone, and may take a second to begin. */
const job = <T>(url: string, more: Partial<HiddenJob<T>> = {}): HiddenJob<T> => ({
  arrived: (seen) => seen === url,
  come: 1_000,
  ...more,
});

/**
 * Firefox, as far as the hidden tab meets it (measured in Firefox 162, #76):
 * a tab sent to an address says it is loading, with no address, while the
 * page before is still there; then that it is loading the new address; then
 * that it is complete. `stuck` addresses never begin to load. A tab closed
 * says so (`tabs.onRemoved`), which the in-memory browser does not.
 */
function firefox({ stuck = [] as string[] } = {}) {
  const fakeUpdate = fakeBrowser.tabs.update.bind(fakeBrowser.tabs) as (
    id: number,
    properties: Browser.tabs.UpdateProperties,
  ) => Promise<Browser.tabs.Tab>;
  const fakeRemove = fakeBrowser.tabs.remove.bind(fakeBrowser.tabs) as (
    id: number,
  ) => Promise<void>;
  const create = vi.spyOn(promised.tabs, "create");
  const hide = vi.spyOn(promised.tabs, "hide");
  const update = vi
    .spyOn(promised.tabs, "update")
    .mockImplementation(async (id, properties) => {
      const tab = await fakeUpdate(id, properties);
      const { url } = properties;
      if (url && !stuck.includes(url)) setTimeout(() => void loads(id, url), LOADS_IN);
      return tab;
    });
  const remove = vi.spyOn(promised.tabs, "remove").mockImplementation(async (ids) => {
    for (const id of [ids].flat()) {
      if (!(await fakeBrowser.tabs.get(id))) throw new Error(`Invalid tab ID: ${id}`);
      // The in-memory browser takes the tab away, then fails to say so.
      await fakeRemove(id).catch(() => undefined);
      await fakeBrowser.tabs.onRemoved.trigger(id, {
        isWindowClosing: false,
        windowId: 0,
      });
    }
  });
  return { create, hide, update, remove };
}

/** Firefox loading `url` in the tab, as it says it; `at` is where it is sent on to. */
async function loads(id: number, url: string, { at = url } = {}) {
  const tab = await fakeBrowser.tabs.get(id);
  if (!tab) return;
  await fakeBrowser.tabs.onUpdated.trigger(id, { status: "loading" }, tab);
  await fakeBrowser.tabs.onUpdated.trigger(
    id,
    { status: "loading", url: at },
    { ...tab, url: at },
  );
  await fakeBrowser.tabs.onUpdated.trigger(
    id,
    { status: "complete" },
    { ...tab, url: at },
  );
}

/** What Firefox says of the tab now: `undefined` once it is closed. */
const tabOf = (id: number): Promise<FirefoxTab | undefined> => fakeBrowser.tabs.get(id);

/** The id of the tab `create` made, of those it made in the test. */
async function made(create: ReturnType<typeof firefox>["create"], index = 0) {
  const tab = (await create.mock.results[index]?.value) as Browser.tabs.Tab | undefined;
  return tab?.id ?? -1;
}

/** Move the clock on by `ms`, in small steps, so that what each step starts runs too. */
async function after(ms: number) {
  for (let passed = 0; passed < ms; passed += 10) await vi.advanceTimersByTimeAsync(10);
}

/** Move the clock on until `work` is through, and give back what it came to. */
async function through<T>(work: Promise<T>): Promise<T> {
  let done = false;
  const ended = work.finally(() => {
    done = true;
  });
  ended.catch(() => undefined);
  for (let passed = 0; !done && passed < 120_000; passed += 10)
    await vi.advanceTimersByTimeAsync(10);
  return ended;
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
});

afterEach(async () => {
  // Every job through and the tab closed: the next test begins with none.
  await after(IDLE * 2);
  vi.useRealTimers();
});

describe("the hidden tab", () => {
  it("is opened at about:blank in the default store, hidden, then sent to the job's page", async () => {
    const { create, hide, update } = firefox();
    const work = vi.fn(async (tabId: number) => `worked in ${tabId}`);

    const end = await through(inHiddenTab(POST, work, job(POST)));

    expect(create).toHaveBeenCalledExactlyOnceWith({
      url: "about:blank",
      active: false,
      cookieStoreId: "firefox-default",
    });
    const id = await made(create);
    expect(hide).toHaveBeenCalledExactlyOnceWith(id);
    expect(update).toHaveBeenCalledExactlyOnceWith(id, { url: POST });
    expect(hide.mock.invocationCallOrder[0]).toBeLessThan(
      update.mock.invocationCallOrder[0] ?? 0,
    );
    expect(work).toHaveBeenCalledExactlyOnceWith(id);
    expect(end).toEqual({ value: `worked in ${id}` });
    expect((await tabOf(id))?.hidden).toBe(true);
  });

  it("is reused by the next job", async () => {
    const { create, update } = firefox();
    const tabs: number[] = [];
    const work = async (tabId: number) => tabs.push(tabId);

    await through(inHiddenTab(POST, work, job(POST)));
    await through(inHiddenTab(WORK, work, job(WORK)));

    expect(create).toHaveBeenCalledOnce();
    expect(tabs).toHaveLength(2);
    expect(tabs[1]).toBe(tabs[0]);
    expect(update.mock.calls).toEqual([
      [tabs[0], { url: POST }],
      [tabs[0], { url: WORK }],
    ]);
  });

  it("runs jobs one after the other, in the order they were asked, and goes on past one that fails", async () => {
    firefox();
    const said: string[] = [];
    const work =
      (name: string, fails = false) =>
      async () => {
        said.push(`${name} begins`);
        await new Promise((resolve) => setTimeout(resolve, 200));
        said.push(`${name} ends`);
        if (fails) throw new Error(`${name} failed`);
        return name;
      };
    const turn = (name: string) => ({
      waiting: () => said.push(`${name} waits`),
      begins: () => said.push(`${name}'s turn`),
    });

    const a = inHiddenTab(POST, work("a"), job(POST, turn("a")));
    const b = inHiddenTab(WORK, work("b", true), job(WORK, turn("b")));
    const c = inHiddenTab(POST, work("c"), job(POST, turn("c")));
    const ends = await through(Promise.allSettled([a, b, c]));

    expect(ends).toEqual([
      { status: "fulfilled", value: { value: "a" } },
      { status: "rejected", reason: new Error("b failed") },
      { status: "fulfilled", value: { value: "c" } },
    ]);
    expect(said).toEqual([
      "b waits",
      "c waits",
      "a's turn",
      "a begins",
      "a ends",
      "b's turn",
      "b begins",
      "b ends",
      "c's turn",
      "c begins",
      "c ends",
    ]);
  });

  it("asks nothing of the page before Firefox says that the tab is loading the job's page", async () => {
    const { create } = firefox({ stuck: [POST] });
    const work = vi.fn(async () => "worked");
    const done = inHiddenTab(POST, work, {
      ...job(POST),
      // Twitter sends the post's address on to the poster's.
      arrived: (seen) => seen.endsWith("/status/1870000000000000001"),
    });
    await after(LOADS_IN);
    const id = await made(create);
    const tab = { id } as Browser.tabs.Tab;

    // A load that begins while the page before is still there.
    await fakeBrowser.tabs.onUpdated.trigger(id, { status: "loading" }, tab);
    // The page before, changing its own address, which is no new page.
    await fakeBrowser.tabs.onUpdated.trigger(
      id,
      { status: "complete", url: "https://x.com/i/status/1870000000000000001" },
      tab,
    );
    // Another page.
    await fakeBrowser.tabs.onUpdated.trigger(
      id,
      { status: "loading", url: "https://x.com/someone/status/42" },
      tab,
    );
    await after(LOADS_IN);
    expect(work).not.toHaveBeenCalled();

    await loads(id, POST, {
      at: "https://x.com/made_up_artist/status/1870000000000000001",
    });

    expect(await through(done)).toEqual({ value: "worked" });
    expect(work).toHaveBeenCalledExactlyOnceWith(id);
  });

  it("is closed once no job has run or waited for a while, and not before", async () => {
    const { remove } = firefox();
    const tabs: number[] = [];
    const work = async (tabId: number) => tabs.push(tabId);

    await through(inHiddenTab(POST, work, job(POST)));
    await after(IDLE - 1_000);
    expect(remove).not.toHaveBeenCalled();

    // A job asked during the wait keeps the tab, and the wait begins again after it.
    await through(inHiddenTab(WORK, work, job(WORK)));
    await after(IDLE - 1_000);
    expect(remove).not.toHaveBeenCalled();
    expect(tabs[1]).toBe(tabs[0]);

    await after(2_000);
    expect(remove).toHaveBeenCalledExactlyOnceWith(tabs[0]);
    expect(await tabOf(tabs[0] ?? -1)).toBeUndefined();
  });

  it("stays on a job's page for as long as the job says, before the next job, which waits", async () => {
    firefox();
    const said: string[] = [];
    const settled = job<string>(POST, {
      settle: (value) => (value === "liked" ? 3_000 : 0),
    });

    // Its answer comes at once: the page settles after it.
    expect(await through(inHiddenTab(POST, async () => "liked", settled))).toEqual({
      value: "liked",
    });
    const second = inHiddenTab(
      WORK,
      async () => {
        said.push("second begins");
        return "bookmarked";
      },
      job(WORK, { waiting: () => said.push("second waits") }),
    );
    await after(2_800);
    expect(said).toEqual(["second waits"]);

    expect(await through(second)).toEqual({ value: "bookmarked" });
    expect(said).toEqual(["second waits", "second begins"]);
  });

  it("keeps the background script awake while a job runs or waits, and until the tab is closed", async () => {
    const { remove } = firefox();
    const stirred = vi.spyOn(promised.runtime, "getPlatformInfo");

    await through(inHiddenTab(POST, async () => "worked", job(POST)));
    const before = stirred.mock.calls.length;
    await after(IDLE - 2 * AWAKE_EVERY);
    expect(stirred.mock.calls.length - before).toBeGreaterThanOrEqual(
      IDLE / AWAKE_EVERY - 3,
    );
    expect(remove).not.toHaveBeenCalled();

    await after(3 * AWAKE_EVERY);
    expect(remove).toHaveBeenCalledOnce();
    const atTheClose = stirred.mock.calls.length;
    await after(10 * AWAKE_EVERY);
    expect(stirred.mock.calls.length).toBe(atTheClose);
  });
});

describe("a hidden tab that became the owner's", () => {
  it.each([
    [
      "shown",
      (id: number) =>
        fakeBrowser.tabs.update(id, { hidden: false } as Browser.tabs.UpdateProperties),
    ],
    ["closed", (id: number) => promised.tabs.remove(id)],
  ])(
    "is left alone once the owner has %s it, and the next job opens a new one",
    async (_, owners) => {
      const { create, update, remove } = firefox();
      const tabs: number[] = [];
      const work = async (tabId: number) => tabs.push(tabId);

      await through(inHiddenTab(POST, work, job(POST)));
      const mine = tabs[0] ?? -1;
      await owners(mine);
      remove.mockClear();
      await through(inHiddenTab(WORK, work, job(WORK)));
      await after(IDLE + 1_000);

      expect(create).toHaveBeenCalledTimes(2);
      expect(tabs[1]).not.toBe(mine);
      // Neither sent anywhere again, nor closed.
      const sent = update.mock.calls.filter(([id, { url }]) => id === mine && url);
      expect(sent).toHaveLength(1);
      expect(remove).toHaveBeenCalledExactlyOnceWith(tabs[1]);
    },
  );

  it("is not closed after the wait where the owner showed it since the last job", async () => {
    const { remove } = firefox();
    let id = -1;

    await through(
      inHiddenTab(
        POST,
        async (tabId) => {
          id = tabId;
        },
        job(POST),
      ),
    );
    await fakeBrowser.tabs.update(id, {
      hidden: false,
    } as Browser.tabs.UpdateProperties);
    await after(IDLE + 1_000);

    expect(remove).not.toHaveBeenCalled();
    expect(await tabOf(id)).toBeDefined();
  });
});

describe("a hidden tab that Firefox does not hide", () => {
  it("runs the job all the same, and is reused and closed as one it hid", async () => {
    const { create, hide, remove } = firefox();
    hide.mockResolvedValue([]);
    const tabs: number[] = [];
    const work = async (tabId: number) => tabs.push(tabId);

    expect(await through(inHiddenTab(POST, work, job(POST)))).toEqual({ value: 1 });
    expect(await through(inHiddenTab(WORK, work, job(WORK)))).toEqual({ value: 2 });
    await after(IDLE + 1_000);

    expect(create).toHaveBeenCalledOnce();
    expect(tabs[1]).toBe(tabs[0]);
    expect(remove).toHaveBeenCalledExactlyOnceWith(tabs[0]);
  });

  it("runs the job all the same where hiding it fails", async () => {
    const { hide } = firefox();
    hide.mockRejectedValue(new Error("An unexpected error occurred"));

    expect(await through(inHiddenTab(POST, async () => "worked", job(POST)))).toEqual({
      value: "worked",
    });
  });
});

describe("a hidden tab a job leaves where the next cannot count on it", () => {
  it("is closed where the job's page did not begin to load in time, and the job says so", async () => {
    const { create, remove } = firefox({ stuck: [POST] });
    const work = vi.fn(async () => "worked");

    expect(await through(inHiddenTab(POST, work, job(POST, { come: 500 })))).toEqual({
      notThere: true,
    });
    expect(work).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledExactlyOnceWith(await made(create));

    expect(
      await through(inHiddenTab(WORK, async () => "bookmarked", job(WORK))),
    ).toEqual({ value: "bookmarked" });
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("is closed where the job says its page did not answer", async () => {
    const { remove } = firefox();

    const end = await through(
      inHiddenTab(
        POST,
        async () => ({ slow: true }),
        job(POST, { keeps: (answer) => !("slow" in answer) }),
      ),
    );

    expect(end).toEqual({ value: { slow: true } });
    expect(remove).toHaveBeenCalledOnce();
  });

  it("is closed where the job failed", async () => {
    const { remove } = firefox();

    await expect(
      through(
        inHiddenTab(
          POST,
          () => Promise.reject(new Error("Something unexpected")),
          job(POST),
        ),
      ),
    ).rejects.toThrow("Something unexpected");
    expect(remove).toHaveBeenCalledOnce();
  });

  it("says the page did not come where the owner closed the tab on its way, and closes nothing", async () => {
    const { create, remove } = firefox({ stuck: [POST] });
    const work = vi.fn(async () => "worked");

    const done = inHiddenTab(POST, work, job(POST, { come: 10_000 }));
    await after(LOADS_IN);
    await promised.tabs.remove(await made(create));
    remove.mockClear();

    expect(await through(done)).toEqual({ notThere: true });
    expect(work).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });
});
