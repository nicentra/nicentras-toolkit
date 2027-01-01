// Where the owner's Shoko is and its API key (#129). The key is a secret: it
// goes into the header of a request to Shoko and nowhere else (`shoko.ts`).
// The background script and the options page read it, a site's page never.
import { keptTogether } from "@/kept/values";

/** Shoko's address, empty until the owner gives one, and the API key it is asked with. */
export type Shoko = { url: string; apiKey: string };

/** Shoko's settings, each where it is text, else empty. */
export function readShoko(value: unknown = {}): Shoko {
  const { url, apiKey } = (value ?? {}) as Record<string, unknown>;
  return {
    url: typeof url === "string" ? url.trim() : "",
    apiKey: typeof apiKey === "string" ? apiKey : "",
  };
}

const SHOKO = keptTogether("local:shokoNhanced.shoko", readShoko);

/**
 * Shoko's settings as they are kept now, and what hears of their changes.
 * They are changed by `keepShoko` of `library.ts`, which forgets the library
 * of an address that is another now.
 */
export const getShoko = SHOKO.get;
export const setShoko = SHOKO.set;
export const watchShoko = SHOKO.watch;
