// A site's session as the browser has it: its cookies, and the values of its
// page's local storage that the app names.
//
// Its values are secrets. They go from the browser's API into the one request
// to the app (`app.ts`) and nowhere else: never shown, logged, kept or put
// into an error.
import { type Browser, browser } from "wxt/browser";
import { isOfSite, originsFor } from "./sites";
import { knownStores, type Store, type Stores, storeToRead } from "./stores";

type Cookie = Browser.cookies.Cookie;

/**
 * Firefox's details of `cookies.getAll`, which the types (Chrome's) lack:
 * `firstPartyDomain: null` has first-party isolation hide no cookie.
 */
interface FirefoxGetAllDetails extends Browser.cookies.GetAllDetails {
  firstPartyDomain?: string | null;
}

/** Firefox's query of tabs, which the types (Chrome's) lack: the tabs of one cookie store. */
interface FirefoxTabsQuery extends Browser.tabs.QueryInfo {
  cookieStoreId?: string;
}

/** Firefox's tab, which the types (Chrome's) lack: the cookie store it is in. */
interface FirefoxTab extends Browser.tabs.Tab {
  cookieStoreId?: string;
}

/** A cookie as the app takes it (the contract's `cookies`). */
export type SentCookie = {
  name: string;
  value: string;
  domain: string;
  hostOnly: boolean;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  /** When it ends, in whole seconds; null for one that ends with the browser's session. */
  expires: number | null;
};

export type Session = {
  cookies: SentCookie[];
  /** The values of the page's local storage that were asked for and found. */
  storage: Record<string, string>;
  /** Whether a page of the site was open, in the same store, to read them from. */
  pageRead: boolean;
  /** The store the cookies were read from; none where no store has any. */
  store: Store | null;
};

/**
 * The cookies that are the site's session: those of the site and of the hosts
 * below it that the browser sends on a first-party request there. That is
 * every one that is not partitioned, and a partitioned one only where its
 * partition is its own site (Cloudflare's `__cf_bm` is such a one), not where
 * it was set while the site was embedded in another.
 */
export function sessionCookies(cookies: readonly Cookie[], site: string): Cookie[] {
  return cookies.filter(
    (cookie) => isOfSite(cookie.domain, site) && firstParty(cookie),
  );
}

function firstParty(cookie: Cookie): boolean {
  const partition = cookie.partitionKey;
  if (!partition?.topLevelSite) return true;
  if (partition.hasCrossSiteAncestor) return false;
  let top: string;
  try {
    top = new URL(partition.topLevelSite).hostname;
  } catch {
    return false;
  }
  return isOfSite(cookie.domain, top);
}

/** A cookie as it is sent: what the contract names, and nothing else. */
export function sentCookie(cookie: Cookie): SentCookie {
  return {
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    hostOnly: cookie.hostOnly,
    path: cookie.path,
    secure: cookie.secure,
    httpOnly: cookie.httpOnly,
    expires:
      cookie.session || cookie.expirationDate === undefined
        ? null
        : Math.floor(cookie.expirationDate),
  };
}

/**
 * The stores that have cookies of the site, and the store it is read from
 * where `chosen` names the one chosen for it. Nothing of a cookie but how
 * many there are leaves here.
 */
export async function storesOf(site: string, chosen?: string): Promise<Stores> {
  return (await cookiesByStore(site, chosen)).stores;
}

/**
 * Read the site's session: its cookies of the store it is read from (`storesOf`),
 * the partitioned ones among them, and the values of `storage` from an open
 * tab of the site in that same store. A site without cookies in any store is
 * not signed in to, and its page is not read.
 */
export async function readSession(
  site: string,
  storage: readonly string[],
  chosen?: string,
): Promise<Session> {
  const { stores, cookies: found } = await cookiesByStore(site, chosen);
  const { read: store } = stores;
  const cookies = store ? (found.get(store.id) ?? []).map(sentCookie) : [];
  if (!store || !cookies.length || !storage.length)
    return { cookies, storage: {}, pageRead: false, store };
  return { cookies, ...(await readPage(site, storage, store.id)), store };
}

/** The session cookies of the site in each store, and which store is read. */
async function cookiesByStore(
  site: string,
  chosen: string | undefined,
): Promise<{ stores: Stores; cookies: Map<string, Cookie[]> }> {
  const known = await knownStores();
  const cookies = new Map<string, Cookie[]>();
  for (const store of known) {
    const details: FirefoxGetAllDetails = {
      domain: site,
      storeId: store.id,
      firstPartyDomain: null,
      // An empty key gives the partitioned cookies along with the others.
      partitionKey: {},
    };
    const own = sessionCookies(await browser.cookies.getAll(details), site);
    if (own.length) cookies.set(store.id, own);
  }
  const having = known.filter((store) => cookies.has(store.id));
  return { stores: { having, ...storeToRead(having, chosen, known) }, cookies };
}

/**
 * The values of `names` in the local storage of the site's open tabs in the
 * store `storeId`, the site's own host first: a host below it keeps a storage
 * of its own. A tab of another store is never read: it would be another
 * account's page.
 */
async function readPage(
  site: string,
  names: readonly string[],
  storeId: string,
): Promise<{ storage: Record<string, string>; pageRead: boolean }> {
  const query: FirefoxTabsQuery = { url: originsFor(site), cookieStoreId: storeId };
  const tabs = (await browser.tabs.query(query))
    .filter((tab: FirefoxTab) => tab.cookieStoreId === storeId)
    .map((tab) => ({ id: tab.id, host: hostOf(tab.url) }))
    .filter(
      (tab) => tab.id !== undefined && tab.host !== null && isOfSite(tab.host, site),
    )
    .sort((a, b) => Number(a.host !== site) - Number(b.host !== site));

  const storage: Record<string, string> = {};
  let pageRead = false;
  for (const tab of tabs) {
    const wanted = names.filter((name) => !(name in storage));
    if (!wanted.length || tab.id === undefined) break;
    try {
      const [frame] = await browser.scripting.executeScript({
        target: { tabId: tab.id },
        func: valuesOf,
        args: [wanted],
      });
      pageRead = true;
      for (const [name, value] of Object.entries(frame?.result ?? {})) {
        if (wanted.includes(name) && typeof value === "string") storage[name] = value;
      }
    } catch {
      // A page the browser runs no script in (an error page, one still
      // loading): the next tab may do.
    }
  }
  return { storage, pageRead };
}

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** Runs in the site's page: the values of its local storage of `names` that it has. */
function valuesOf(names: string[]): Record<string, string> {
  const found: Record<string, string> = {};
  for (const name of names) {
    const value = localStorage.getItem(name);
    if (value !== null) found[name] = value;
  }
  return found;
}
