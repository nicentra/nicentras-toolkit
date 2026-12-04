// A site's session as the browser has it: its cookies, and the values of its
// page's local storage that the app names.
//
// Its values are secrets. They go from the browser's API into the one request
// to the app (`app.ts`) and nowhere else: never shown, logged, kept or put
// into an error.
import { type Browser, browser } from "wxt/browser";
import { isOfSite, originsFor } from "./sites";

type Cookie = Browser.cookies.Cookie;

/**
 * Firefox's details of `cookies.getAll`, which the types (Chrome's) lack:
 * `firstPartyDomain: null` has first-party isolation hide no cookie.
 */
interface FirefoxGetAllDetails extends Browser.cookies.GetAllDetails {
  firstPartyDomain?: string | null;
}

/** Firefox's own cookie store: not a private window's, not a container's. */
const DEFAULT_STORE = "firefox-default";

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
  /** Whether a page of the site was open to read them from. */
  pageRead: boolean;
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
 * Read the site's session: its cookies of the default cookie store, the
 * partitioned ones among them, and the values of `storage` from an open tab of
 * the site. A site without cookies is not signed in to, and its page is not
 * read.
 */
export async function readSession(
  site: string,
  storage: readonly string[],
): Promise<Session> {
  const details: FirefoxGetAllDetails = {
    domain: site,
    storeId: DEFAULT_STORE,
    firstPartyDomain: null,
    // An empty key gives the partitioned cookies along with the others.
    partitionKey: {},
  };
  const cookies = sessionCookies(await browser.cookies.getAll(details), site).map(
    sentCookie,
  );
  if (!cookies.length || !storage.length)
    return { cookies, storage: {}, pageRead: false };
  return { cookies, ...(await readPage(site, storage)) };
}

/**
 * The values of `names` in the local storage of the site's open tabs, the
 * site's own host first: a host below it keeps a storage of its own.
 */
async function readPage(
  site: string,
  names: readonly string[],
): Promise<{ storage: Record<string, string>; pageRead: boolean }> {
  const tabs = (await browser.tabs.query({ url: originsFor(site) }))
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
