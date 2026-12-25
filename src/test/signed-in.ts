// The browser as Media Toolkit's sending finds it, for the unit tests: the
// sites the extension may read, their cookies in each store and their tabs.
import { vi } from "vitest";
import type { Browser } from "wxt/browser";
import { leaveFor } from "../tools/media-toolkit/address";
import { originsFor } from "../tools/media-toolkit/sites";
import { promised } from "./browser";
import { browserTabs, type Look, type OpenTab } from "./tabs";

/** Where the stand-in app is, and its token. */
export const ADDRESS = "http://127.0.0.1:8000";
export const TOKEN = "the token of the test";
export const COOKIE_VALUE = "the session cookie of the test";
export const PAGE_VALUE = "the page value of the test";

/** A container's cookie store. */
export const WORK = "firefox-container-2";

export function cookie(
  name: string,
  domain: string,
  storeId = "firefox-default",
): Browser.cookies.Cookie {
  return {
    name,
    value: COOKIE_VALUE,
    domain,
    storeId,
    session: false,
    hostOnly: !domain.startsWith("."),
    expirationDate: 1797242400,
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "lax",
  };
}

/** The browser lets the extension call the app, and read the sites of `leave`. */
export function leaveGiven(leave: string[] = []) {
  const granted = [...leaveFor(ADDRESS), ...leave.flatMap(originsFor)];
  vi.spyOn(promised.permissions, "contains").mockImplementation(
    async ({ origins = [] }) => origins.every((origin) => granted.includes(origin)),
  );
}

/**
 * The browser: the sites the extension may read, its containers, the sites'
 * cookies in each store and their open tabs (in the default store unless a
 * tab says another).
 */
export function browserHas({
  leave,
  containers = [],
  cookies = [],
  tabs = [],
  own,
}: {
  leave: string[];
  containers?: { cookieStoreId: string; name: string }[];
  cookies?: Browser.cookies.Cookie[];
  tabs?: OpenTab[];
  /** What the tab the extension opens for a page shows. */
  own?: (address: string, store: string) => Look[];
}) {
  vi.spyOn(promised.contextualIdentities, "query").mockResolvedValue(containers);
  leaveGiven(leave);
  const getAll = vi
    .spyOn(promised.cookies, "getAll")
    .mockImplementation(async ({ domain = "", storeId }) =>
      cookies.filter(
        (c) => c.storeId === storeId && c.domain.replace(/^\./, "").endsWith(domain),
      ),
    );
  // Each page has a value of its own store, the one the extension opens too,
  // unless the test says what that one shows.
  const valueIn = (store = "firefox-default") =>
    store === "firefox-default" ? PAGE_VALUE : `${PAGE_VALUE} in ${store}`;
  const opened = browserTabs({
    open: tabs.map((tab) => ({
      ...tab,
      values: { bcTokenSha: valueIn(tab.cookieStoreId) },
    })),
    own:
      own ??
      ((url, store): Look[] => [
        { url, status: "complete", values: { bcTokenSha: valueIn(store) } },
      ]),
  });
  return { getAll, opened };
}
