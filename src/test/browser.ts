// The promise forms of the browser functions that tests stub.
//
// Vitest's `spyOn` sees only the last overload of a function, which for the
// extension API is the one that takes a callback. Each of these is the same
// object as `fakeBrowser`'s, seen by the overload that returns a promise, so
// `vi.spyOn(promised.cookies, "getAll").mockResolvedValue(…)` is typed.
import type { Browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";

import type { PageValues } from "../tools/media-toolkit/session";

/**
 * Firefox's containers (`contextualIdentities`), which neither the types nor
 * `fakeBrowser` have. The test browser has none until a test says otherwise:
 * `vi.spyOn(promised.contextualIdentities, "query").mockResolvedValue(…)`.
 */
const contextualIdentities = {
  async query(_details: {
    name?: string;
  }): Promise<{ cookieStoreId: string; name: string }[]> {
    return [];
  },
};
Object.assign(fakeBrowser, { contextualIdentities });

/**
 * Firefox's `tabs.hide`, which neither the types nor `fakeBrowser` have. As
 * Firefox does, it hides each tab that is there, and neither active nor
 * hidden already, which then says `hidden` (and `tabs.onUpdated` says so),
 * and answers the ids it hid; a tab that is not there is an error. Where
 * Firefox refuses: `vi.spyOn(promised.tabs, "hide").mockResolvedValue([])`.
 */
const fakeUpdate = fakeBrowser.tabs.update.bind(fakeBrowser.tabs) as (
  tabId: number,
  properties: Browser.tabs.UpdateProperties,
) => Promise<Browser.tabs.Tab>;

async function hide(tabIds: number | number[]): Promise<number[]> {
  const hidden: number[] = [];
  for (const id of [tabIds].flat()) {
    const tab: (Browser.tabs.Tab & { hidden?: boolean }) | undefined =
      await fakeBrowser.tabs.get(id);
    if (!tab) throw new Error(`Invalid tab ID: ${id}`);
    if (tab.active || tab.hidden) continue;
    // The in-memory browser's own, which a test's spy on `update` does not see.
    await fakeUpdate(id, { hidden: true } as Browser.tabs.UpdateProperties);
    hidden.push(id);
  }
  return hidden;
}
const tabs = Object.assign(fakeBrowser.tabs, { hide });

export const promised = {
  contextualIdentities,
  cookies: fakeBrowser.cookies as {
    getAll(details: Browser.cookies.GetAllDetails): Promise<Browser.cookies.Cookie[]>;
  },
  permissions: fakeBrowser.permissions as {
    contains(permissions: Browser.permissions.Permissions): Promise<boolean>;
    request(permissions: Browser.permissions.Permissions): Promise<boolean>;
  },
  runtime: fakeBrowser.runtime as {
    sendMessage(message: unknown): Promise<unknown>;
    getPlatformInfo(): Promise<Browser.runtime.PlatformInfo>;
  },
  scripting: fakeBrowser.scripting as {
    executeScript(
      injection: Browser.scripting.ScriptInjection<[string[]], PageValues>,
    ): Promise<Browser.scripting.InjectionResult<PageValues>[]>;
  },
  tabs: tabs as {
    query(
      query: Browser.tabs.QueryInfo & { cookieStoreId?: string },
    ): Promise<(Browser.tabs.Tab & { cookieStoreId?: string })[]>;
    create(
      properties: Browser.tabs.CreateProperties & { cookieStoreId?: string },
    ): Promise<Browser.tabs.Tab>;
    get(tabId: number): Promise<Browser.tabs.Tab>;
    update(
      tabId: number,
      properties: Browser.tabs.UpdateProperties,
    ): Promise<Browser.tabs.Tab>;
    remove(tabIds: number | number[]): Promise<void>;
    sendMessage(tabId: number, message: unknown): Promise<unknown>;
    hide(tabIds: number | number[]): Promise<number[]>;
  },
};
