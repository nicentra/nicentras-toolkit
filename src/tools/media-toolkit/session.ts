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

/** Firefox's properties of a new tab, which the types (Chrome's) lack: its cookie store. */
interface FirefoxCreateProperties extends Browser.tabs.CreateProperties {
  cookieStoreId?: string;
}

/**
 * How long the reading of a site's page may take in all, in ms, the tab the
 * extension opens for it included: a site that does not load holds up no
 * sending for longer.
 */
export const PAGE_TIME = 15_000;
/**
 * How long a page that has finished loading is read again for a value that is
 * not there yet, in ms: the page's script may set it only then.
 */
export const SETTLE_TIME = 1_000;
/** How often the extension's own tab is looked at and read while it loads, in ms. */
const LOOK_EVERY = 250;

/**
 * How the site's page was read for the values the app wants:
 * - `unasked`: nothing of it was wanted, or the site has no cookies;
 * - `read`: a page of the site, in the store read, was read;
 * - `failed`: no page could be read: the tab the extension opened did not
 *   open, or ended on a page that runs no script (an error page);
 * - `elsewhere`: that tab ended on another site;
 * - `slow`: it did not load in time (`PAGE_TIME`).
 */
export type PageRead = "unasked" | "read" | "failed" | "elsewhere" | "slow";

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
  /** How the site's page was read for them. */
  page: PageRead;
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
 * the partitioned ones among them, and the values of `storage` from the site's
 * page in that same store (`readPage`). A site without cookies in any store is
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
    return { cookies, storage: {}, page: "unasked", store };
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
 * The values of `names` in the local storage of the site's page in the store
 * `storeId`. First from its open tabs there that are loaded, the site's own
 * host first: a host below it keeps a storage of its own. A tab that is not
 * loaded (Firefox's restored and unloaded tabs) is passed over, and never
 * woken. Where values are still missing, from a tab the extension opens for
 * it, in the background and in that same store, and closes again
 * (`readOwnTab`). A tab of another store is never read: it would be another
 * account's page.
 */
async function readPage(
  site: string,
  names: readonly string[],
  storeId: string,
): Promise<{ storage: Record<string, string>; page: PageRead }> {
  const query: FirefoxTabsQuery = { url: originsFor(site), cookieStoreId: storeId };
  const tabs = (await browser.tabs.query(query))
    .filter((tab: FirefoxTab) => tab.cookieStoreId === storeId)
    .map((tab) => ({
      id: tab.id,
      url: tab.url,
      host: hostOf(tab.url),
      loaded: !tab.discarded,
    }))
    .filter(
      (tab) => tab.id !== undefined && tab.host !== null && isOfSite(tab.host, site),
    )
    .sort((a, b) => Number(a.host !== site) - Number(b.host !== site));

  const storage: Record<string, string> = {};
  let read = false;
  /** The tabs that were passed over or could not be read, in their order. */
  const unread: string[] = [];
  for (const tab of tabs) {
    const wanted = stillWanted(names, storage);
    if (!wanted.length) break;
    const found =
      tab.loaded && tab.id !== undefined ? await runIn(tab.id, wanted, site) : null;
    if (found) {
      read = true;
      Object.assign(storage, found);
    } else if (tab.url) unread.push(tab.url);
  }
  if (!stillWanted(names, storage).length) return { storage, page: "read" };

  // The site's own address as one of its tabs has it (its scheme and port),
  // one that gave nothing first; else the site's front page.
  const at = [...unread, ...tabs.map((tab) => tab.url)].find(Boolean);
  const address = at ? `${new URL(at).origin}/` : `https://${site}/`;
  const own = await readOwnTab(site, address, storeId, names, storage);
  return { storage, page: read ? "read" : own };
}

/**
 * Open the site's page at `address` in a tab of the extension's own, in the
 * background and in the store `storeId`, and read the values of `names` that
 * `storage` lacks into it: as soon as a script runs in the page, and again
 * until every one is there, the page has finished loading and `SETTLE_TIME`
 * has passed, or `PAGE_TIME` is up. A page that ends on another site is not
 * read. The tab is closed again whatever came of it, and no other tab is
 * touched.
 */
async function readOwnTab(
  site: string,
  address: string,
  storeId: string,
  names: readonly string[],
  storage: Record<string, string>,
): Promise<Exclude<PageRead, "unasked">> {
  let late = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Comes once the time is up, in place of a script that is still running. */
  const timeUp = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      late = true;
      resolve(null);
    }, PAGE_TIME);
  });
  let id: number | undefined;
  try {
    const properties: FirefoxCreateProperties = {
      url: address,
      active: false,
      cookieStoreId: storeId,
    };
    id = (await browser.tabs.create(properties)).id;
    if (id === undefined) return "failed";

    let read = false;
    /** Since when, in looks, the tab has been loaded at the same address. */
    let settled = 0;
    let seen: string | undefined;
    while (!late) {
      const tab = await browser.tabs.get(id);
      const onSite = isOn(tab.url, site);
      if (onSite) {
        const found = await Promise.race([
          runIn(id, stillWanted(names, storage), site),
          timeUp,
        ]);
        if (found) {
          Object.assign(storage, found);
          if (tab.status === "complete") read = true;
        }
        if (!stillWanted(names, storage).length) return "read";
      }
      settled = tab.status === "complete" && tab.url === seen ? settled + 1 : 0;
      seen = tab.url;
      if (settled * LOOK_EVERY >= SETTLE_TIME) {
        if (read) return "read";
        // Loaded at the site, and no script runs in it: an error page.
        return onSite ? "failed" : "elsewhere";
      }
      await pause(LOOK_EVERY);
    }
    return read ? "read" : "slow";
  } catch {
    // The tab did not open, or was closed before it was read.
    return "failed";
  } finally {
    clearTimeout(timer);
    // Only the tab the extension made. One the owner closed first is gone already.
    if (id !== undefined) await browser.tabs.remove(id).catch(() => undefined);
  }
}

/**
 * The values of `names` that the page in the tab has, where it is a page of
 * the site; none where no script runs in it, or it is another site's.
 */
async function runIn(
  tabId: number,
  names: readonly string[],
  site: string,
): Promise<Record<string, string> | null> {
  try {
    const [frame] = await browser.scripting.executeScript({
      target: { tabId },
      func: valuesOf,
      args: [[...names]],
      // As soon as the page's document is there: the value may be kept from
      // an earlier visit, before the page has finished loading.
      injectImmediately: true,
    });
    // The page says where it is: a tab can move on to another site between
    // a look at its address and the script.
    if (!frame?.result || !isOfSite(frame.result.host, site)) return null;
    const found: Record<string, string> = {};
    for (const [name, value] of Object.entries(frame.result.values)) {
      if (names.includes(name) && typeof value === "string") found[name] = value;
    }
    return found;
  } catch {
    // A page the browser runs no script in: an error page, one that is not
    // loaded, one that is still on its way.
    return null;
  }
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stillWanted(names: readonly string[], storage: Record<string, string>) {
  return names.filter((name) => !(name in storage));
}

/** Whether an address is on the site or a host below it. */
function isOn(url: string | undefined, site: string): boolean {
  const host = hostOf(url);
  return host !== null && isOfSite(host, site);
}

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** What the script in a page of the site gives: where it ran, and the values it found. */
export type PageValues = { host: string; values: Record<string, string> };

/**
 * Runs in the site's page: its host, and the values of its local storage of
 * `names` that it has.
 */
function valuesOf(names: string[]): PageValues {
  const values: Record<string, string> = {};
  for (const name of names) {
    const value = localStorage.getItem(name);
    if (value !== null) values[name] = value;
  }
  return { host: location.hostname, values };
}
