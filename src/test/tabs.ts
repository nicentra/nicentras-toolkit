// The browser's tabs as the unit tests make them: the tabs that are open, each
// with what its page keeps, and the hidden tab the extension opens for a site's
// page (`tabs.create`, `tabs.hide`, `tabs.update`), look by look as it loads.
import { vi } from "vitest";
import type { Browser } from "wxt/browser";
import { promised } from "./browser";

/** A tab that is open in the browser. */
export type OpenTab = {
  id: number;
  url: string;
  /** Its cookie store; the default one where none is said. */
  cookieStoreId?: string;
  /** Unloaded by Firefox (a restored session, or to save memory): no script runs in it. */
  discarded?: boolean;
  /** What its page keeps in its local storage. */
  values?: Record<string, string>;
};

/** One look at the tab the extension opened (`tabs.get`), and what a script in it finds. */
export type Look = {
  /** Its address, as the extension sees it; none where it may not see it (another site). */
  url?: string;
  status: "loading" | "complete";
  /**
   * What its page keeps in its local storage; `null` where no script runs in
   * it (an error page, one still on its way), `"hangs"` where the script
   * never comes back.
   */
  values: Record<string, string> | null | "hangs";
};

/** The id the browser gives the tab the extension opens. */
export const OWN_TAB = 900;

/**
 * Put the tabs in place of the browser's: `open` are open, and the tab the
 * extension opens shows `own(address, store)` once it is sent to an address,
 * one look each time it is looked at, the last one again once they are
 * through. `closedAfter` closes it, and `shownAfter` shows it in the tab
 * strip, as the owner might, after that many looks.
 */
export function browserTabs({
  open = [],
  own = (url) => [{ url, status: "complete", values: {} }],
  closedAfter,
  shownAfter,
}: {
  open?: OpenTab[];
  own?: (address: string, store: string) => Look[];
  closedAfter?: number;
  shownAfter?: number;
}) {
  let looks: Look[] = [];
  let looked = 0;
  let shown: Look | undefined;
  let ownOpen = false;
  let ownHidden = false;
  let ownStore = "";

  vi.spyOn(promised.tabs, "query").mockImplementation(async ({ cookieStoreId }) =>
    open
      .map((tab) => ({ cookieStoreId: "firefox-default", discarded: false, ...tab }))
      .filter((tab) => tab.cookieStoreId === cookieStoreId)
      .map(
        ({ values: _, ...tab }) => tab as Browser.tabs.Tab & { cookieStoreId: string },
      ),
  );
  const create = vi
    .spyOn(promised.tabs, "create")
    .mockImplementation(async ({ cookieStoreId = "firefox-default" }) => {
      ownStore = cookieStoreId;
      ownOpen = true;
      ownHidden = false;
      return { id: OWN_TAB } as Browser.tabs.Tab;
    });
  vi.spyOn(promised.tabs, "hide").mockImplementation(async () => {
    ownHidden = true;
    return [OWN_TAB];
  });
  const sent: { url: string; hidden: boolean }[] = [];
  vi.spyOn(promised.tabs, "update").mockImplementation(async (tabId, { url = "" }) => {
    if (tabId !== OWN_TAB || !ownOpen) throw new Error(`Invalid tab ID: ${tabId}`);
    sent.push({ url, hidden: ownHidden });
    looks = own(url, ownStore);
    return { id: OWN_TAB } as Browser.tabs.Tab;
  });
  vi.spyOn(promised.tabs, "get").mockImplementation(async (tabId) => {
    if (tabId !== OWN_TAB || !ownOpen) throw new Error(`Invalid tab ID: ${tabId}`);
    if (closedAfter !== undefined && looked >= closedAfter) {
      ownOpen = false;
      throw new Error(`Invalid tab ID: ${tabId}`);
    }
    if (shownAfter !== undefined && looked >= shownAfter) ownHidden = false;
    shown = looks[Math.min(looked, looks.length - 1)];
    looked++;
    return {
      id: OWN_TAB,
      url: shown?.url,
      status: shown?.status,
      hidden: ownHidden,
    } as Browser.tabs.Tab & { hidden: boolean };
  });
  const remove = vi.spyOn(promised.tabs, "remove").mockImplementation(async (id) => {
    if (id !== OWN_TAB || !ownOpen) throw new Error(`Invalid tab ID: ${String(id)}`);
    ownOpen = false;
  });
  const executeScript = vi
    .spyOn(promised.scripting, "executeScript")
    .mockImplementation(async (injection) => {
      const { target } = injection;
      const names = ("args" in injection && injection.args?.[0]) || [];
      if (target.tabId === OWN_TAB) {
        if (!ownOpen || !shown) throw new Error("An unexpected error occurred");
        if (shown.values === "hangs") return new Promise(() => undefined);
        if (shown.values === null) throw new Error("An unexpected error occurred");
        return inPage(
          shown.url ?? "https://another-site.example/",
          shown.values,
          names,
        );
      }
      const tab = open.find((tab) => tab.id === target.tabId);
      // As Firefox 161 answers for a tab it unloaded.
      if (!tab || tab.discarded) throw new Error("An unexpected error occurred");
      return inPage(tab.url, tab.values ?? {}, names);
    });

  return {
    create,
    remove,
    /** Each address the extension's tab was sent to, and whether it was hidden then. */
    sent,
    executeScript,
    /** The tabs a script was run in, in order. */
    scripted: () => executeScript.mock.calls.map(([call]) => call.target.tabId),
    /** Whether the tab the extension opened is open still. */
    ownOpen: () => ownOpen,
  };
}

/** What the extension's script gives in a page at `url` that keeps `values`. */
function inPage(url: string, values: Record<string, string>, names: string[]) {
  return [
    {
      documentId: "the page",
      frameId: 0,
      result: {
        host: new URL(url).hostname,
        values: Object.fromEntries(
          Object.entries(values).filter(([name]) => names.includes(name)),
        ),
      },
    },
  ];
}

/**
 * Run `work` with the clock in the test's hands, moving it on in small steps
 * until the work is through, and say how long it took on that clock, in ms.
 */
export async function overTime<T>(
  work: () => Promise<T>,
): Promise<{ value: T; took: number }> {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    let done = false;
    const running = work().finally(() => {
      done = true;
    });
    let took = 0;
    while (!done && took < 120_000) {
      await vi.advanceTimersByTimeAsync(50);
      if (!done) took += 50;
    }
    return { value: await running, took };
  } finally {
    vi.useRealTimers();
  }
}
