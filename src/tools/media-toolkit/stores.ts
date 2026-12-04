// Which of the browser's cookie stores a site's session is read from: Firefox's
// default one, or a container's ("contextual identities"). A private window's
// store is never read: what is signed in to there is not meant to be kept.
import { browser } from "wxt/browser";

/** Firefox's own cookie store: not a private window's, not a container's. */
export const DEFAULT_STORE = "firefox-default";

/** A cookie store the tool reads. */
export type Store = {
  /** Its `cookieStoreId`. */
  id: string;
  /** The container's name; null for the default store. */
  container: string | null;
};

/** A store chosen for a site that is not read, and why. */
export type PassedOver = {
  id: string;
  /** The container's name; null for the default store and for a container that is gone. */
  container: string | null;
  /** `gone`: no such container any more. `empty`: no cookie of the site there. */
  why: "gone" | "empty";
};

/** Which stores have cookies of a site, and which of them it is read from. */
export type Stores = {
  /** The stores that have cookies of the site: the default one first, then the containers in Firefox's order. */
  having: Store[];
  /** The store the site is read from; none where no store has its cookies. */
  read: Store | null;
  /** A choice that is not followed, and why. */
  passedOver: PassedOver | null;
};

/**
 * A container as Firefox's `contextualIdentities` gives it, as far as the tool
 * uses it. The types of `browser` follow Chrome's, which has no containers.
 */
export type Container = { cookieStoreId: string; name: string };

/** Firefox's `contextualIdentities`, which the types (Chrome's) lack. */
export interface FirefoxContainers {
  query(details: { name?: string }): Promise<Container[]>;
}

/** Firefox's API, with what the tool uses of it that the types lack. */
type FirefoxBrowser = typeof browser & { contextualIdentities?: FirefoxContainers };

/**
 * The stores the tool reads: the default one, then each container in
 * Firefox's order. Where containers are switched off (Firefox then says they
 * are disabled) or cannot be asked about, the default store alone.
 */
export async function knownStores(): Promise<Store[]> {
  const stores: Store[] = [{ id: DEFAULT_STORE, container: null }];
  try {
    const containers = await (browser as FirefoxBrowser).contextualIdentities?.query(
      {},
    );
    for (const { cookieStoreId, name } of containers ?? [])
      stores.push({ id: cookieStoreId, container: name });
  } catch {
    // Containers are switched off: the default store is all there is.
  }
  return stores;
}

/**
 * The store a site is read from, given the stores that have its cookies (in
 * the order of `knownStores`) and the one chosen for it, if any. The chosen
 * one where it has cookies of the site; else the default store where it has
 * them, else the first container that has them. A choice that is not
 * followed is said, with why: the container is gone, or the store has no
 * cookie of the site any more.
 */
export function storeToRead(
  having: readonly Store[],
  chosen: string | undefined,
  known: readonly Store[],
): Pick<Stores, "read" | "passedOver"> {
  const picked = chosen && having.find((store) => store.id === chosen);
  if (picked) return { read: picked, passedOver: null };
  const read = having.find((store) => store.id === DEFAULT_STORE) ?? having[0] ?? null;
  // Where there are no containers (they are switched off), nothing is said of them.
  const containers = known.some((store) => store.container !== null);
  if (!chosen || !containers) return { read, passedOver: null };
  const still = known.find((store) => store.id === chosen);
  return {
    read,
    passedOver: still
      ? { id: chosen, container: still.container, why: "empty" }
      : { id: chosen, container: null, why: "gone" },
  };
}
