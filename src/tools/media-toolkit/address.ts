// Where Media Toolkit is: on this machine, or on another one over HTTPS.
import { browser } from "wxt/browser";

/** The address the app listens on when it is started as it comes. */
export const DEFAULT_ADDRESS = "http://127.0.0.1:8000";

/**
 * This machine's own names, the only ones the app is called on over `http://`:
 * a session must not cross a network in the clear.
 */
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

export type TakenAddress =
  | { ok: true; address: string }
  | { ok: false; reason: string };

/**
 * The app's address as typed into the options, written as its origin
 * (`http://127.0.0.1:8000`, `https://media-toolkit.example`), or why it is not
 * taken. An address without a scheme is taken as `http://` on this machine and
 * as `https://` anywhere else; a path after it is left out.
 */
export function takeAddress(typed: string): TakenAddress {
  const text = typed.trim();
  if (!text) {
    return {
      ok: false,
      reason: "Type the address that the app's Settings page shows.",
    };
  }
  let url: URL;
  try {
    url = new URL(text.includes("://") ? text : `http://${text}`);
    if (!text.includes("://") && !LOOPBACK.has(url.hostname))
      url = new URL(`https://${text}`);
  } catch {
    return { ok: false, reason: `"${text}" is not an address.` };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return {
      ok: false,
      reason: "Only an address that starts with https:// or http:// is taken.",
    };
  }
  if (url.protocol === "http:" && !LOOPBACK.has(url.hostname)) {
    return {
      ok: false,
      reason:
        "An address that is not on this machine (127.0.0.1, localhost or [::1]) has to start with https://: a session must not cross a network in the clear.",
    };
  }
  if (url.username || url.password) {
    return { ok: false, reason: "The address takes no user name or password." };
  }
  return { ok: true, address: url.origin };
}

/**
 * The leave Firefox gives to call the app at `address`, one `takeAddress`
 * took: its host, at any port. With it, the browser hands the app's answers to
 * the extension without CORS. The manifest has this machine's names over
 * `http://` (`host_permissions` in `wxt.config.ts`); any other is an optional
 * host permission, asked from the click on "Connect".
 */
export function leaveFor(address: string): string[] {
  const { protocol, hostname } = new URL(address);
  return [`${protocol}//${hostname}/*`];
}

/** Whether Firefox lets the extension call the app at `address`. */
export async function mayReach(address: string): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins: leaveFor(address) });
  } catch {
    return false;
  }
}
