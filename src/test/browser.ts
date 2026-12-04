// The promise forms of the browser functions that tests stub.
//
// Vitest's `spyOn` sees only the last overload of a function, which for the
// extension API is the one that takes a callback. Each of these is the same
// object as `fakeBrowser`'s, seen by the overload that returns a promise, so
// `vi.spyOn(promised.cookies, "getAll").mockResolvedValue(…)` is typed.
import type { Browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";

type StorageValues = Record<string, string>;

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
      injection: Browser.scripting.ScriptInjection<[string[]], StorageValues>,
    ): Promise<Browser.scripting.InjectionResult<StorageValues>[]>;
  },
  tabs: fakeBrowser.tabs as {
    query(
      query: Browser.tabs.QueryInfo & { cookieStoreId?: string },
    ): Promise<(Browser.tabs.Tab & { cookieStoreId?: string })[]>;
  },
};
