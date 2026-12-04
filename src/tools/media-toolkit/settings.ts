// What the tool keeps, in `browser.storage.local`, each key under the tool's
// own name. The token is the one secret it keeps; no value of a session is
// ever kept.
import { storage } from "#imports";
import { DEFAULT_ADDRESS } from "./address";
import type { Checked, Connection } from "./app";
import type { SiteResult } from "./send";
import type { PageRead } from "./session";

/** Where the app is: an origin `takeAddress` took. */
export const address = storage.defineItem<string>("local:mediaToolkit.address", {
  fallback: DEFAULT_ADDRESS,
});

/** The token the app made and the owner pasted. Empty until then. */
export const token = storage.defineItem<string>("local:mediaToolkit.token", {
  fallback: "",
});

/**
 * The last sending that is through: when, and what came of it for each site,
 * without its session.
 */
export type LastSent = { at: number; results: SiteResult[] };

export const lastSent = storage.defineItem<LastSent | null>(
  "local:mediaToolkit.lastSent",
  {
    fallback: null,
  },
);

/**
 * What a site said of who is signed in with the session the app keeps, and
 * when it was asked, in milliseconds. The account's handle is no secret of
 * the session, and is kept.
 */
export type Answer = Checked & { at: number };

/**
 * The last answer of each site, by site. An answer is about the session it
 * was asked of: a new sending of the site replaces it with that sending's
 * check, or clears it where nothing was checked.
 */
export const answers = storage.defineItem<Record<string, Answer>>(
  "local:mediaToolkit.answers",
  { fallback: {} },
);

/**
 * What the last sending of a site missed of its page's values: their names,
 * how the page was read for them and from which container, and which session
 * the app got then (its `saved`, in seconds), so that it is said of that
 * session alone. Nothing of a value.
 */
export type Missed = {
  missing: string[];
  page: PageRead;
  container: string | null;
  saved: number | null;
};

/**
 * What the last sending of each site missed, by site, kept as an answer is:
 * a new sending of the site replaces it, or takes it away where nothing is
 * missing; a site that was not sent keeps it.
 */
export const missed = storage.defineItem<Record<string, Missed>>(
  "local:mediaToolkit.missed",
  { fallback: {} },
);

/**
 * The cookie store chosen for a site, by site, as its `cookieStoreId`: where
 * a site has cookies in more than one store (the default one and containers),
 * it is read from this one. A site without a choice is read from the default
 * store where it has cookies there, else from the first container that has
 * them (`stores.ts`).
 */
export const chosenStores = storage.defineItem<Record<string, string>>(
  "local:mediaToolkit.chosenStores",
  { fallback: {} },
);

/**
 * The last sending that began: when, in ms, and the sites it was to send.
 * It is written before anything is sent and taken away once the sending is
 * through, so one that is left was cut off (the browser quit or crashed).
 */
export type Begun = { at: number; sites: string[] };

export const begun = storage.defineItem<Begun | null>("local:mediaToolkit.begun", {
  fallback: null,
});

/** The address and the token, or none where no token was given yet. */
export async function connection(): Promise<Connection | null> {
  const [where, secret] = await Promise.all([address.getValue(), token.getValue()]);
  return secret ? { address: where, token: secret } : null;
}
