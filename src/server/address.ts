// The addresses of the owner's own servers, as they are given on the options
// page (EH nHanced's Transmission, qBittorrent and LANraragi, Shoko nHanced's
// Shoko): what is taken as one, and Firefox's leave to reach it.
import { browser } from "wxt/browser";

/** What is said of an address where it is not taken. */
type Words = {
  /** An address as one is typed. */
  example: string;
  /** What to do about a user name or a password in it. */
  credentials: string;
};

/**
 * What a typed address is taken as: an `http://` or `https://` address, with
 * no user name or password in it. An empty one is `fallback`.
 */
export function takeAddress(
  typed: string,
  fallback: string,
  { example, credentials }: Words,
): { ok: true; url: string } | { ok: false; reason: string } {
  const trimmed = typed.trim();
  if (!trimmed) return { ok: true, url: fallback };
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return {
      ok: false,
      reason: `"${trimmed}" is no address: type one such as ${example}.`,
    };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    return { ok: false, reason: "Only an http:// or https:// address is taken." };
  if (url.username || url.password) return { ok: false, reason: credentials };
  return { ok: true, url: trimmed };
}

/**
 * The leave Firefox gives to reach `url`: its host, at any port. This
 * machine's names over `http://` are under Media Toolkit's host permissions,
 * which the manifest has; any other is an optional one. None for an address
 * that is not taken.
 */
export function leaveFor(url: string): string[] | null {
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol !== "http:" && protocol !== "https:") return null;
    return [`${protocol}//${hostname}/*`];
  } catch {
    return null;
  }
}

/** Whether Firefox lets the extension reach `url`. */
export async function mayReach(url: string): Promise<boolean> {
  const origins = leaveFor(url);
  if (!origins) return false;
  try {
    return await browser.permissions.contains({ origins });
  } catch {
    return false;
  }
}
