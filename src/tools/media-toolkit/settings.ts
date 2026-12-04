// What the tool keeps, in `browser.storage.local`, each key under the tool's
// own name. The token is the one secret it keeps; no value of a session is
// ever kept.
import { storage } from "#imports";
import { DEFAULT_ADDRESS } from "./address";
import type { Connection } from "./app";
import type { SiteResult } from "./send";

/** Where the app is: an origin `takeAddress` took. */
export const address = storage.defineItem<string>("local:mediaToolkit.address", {
  fallback: DEFAULT_ADDRESS,
});

/** The token the app made and the owner pasted. Empty until then. */
export const token = storage.defineItem<string>("local:mediaToolkit.token", {
  fallback: "",
});

/** The last sending: when, and what came of it for each site, without its session. */
export type LastSent = { at: number; results: SiteResult[] };

export const lastSent = storage.defineItem<LastSent | null>(
  "local:mediaToolkit.lastSent",
  {
    fallback: null,
  },
);

/** The address and the token, or none where no token was given yet. */
export async function connection(): Promise<Connection | null> {
  const [where, secret] = await Promise.all([address.getValue(), token.getValue()]);
  return secret ? { address: where, token: secret } : null;
}
