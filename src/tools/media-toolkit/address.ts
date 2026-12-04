// Where Media Toolkit is: an address on this machine, and nowhere else.

/** The address the app listens on when it is started as it comes. */
export const DEFAULT_ADDRESS = "http://127.0.0.1:8000";

/**
 * The hosts the extension may call the app on, as `host_permissions` in
 * `wxt.config.ts` lists them. A session must not cross a network in the clear,
 * and with these the browser hands the app's answers to the extension.
 */
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

export type TakenAddress =
  | { ok: true; address: string }
  | { ok: false; reason: string };

/**
 * The app's address as typed into the options, written as its origin
 * (`http://127.0.0.1:8000`), or why it is not taken. An address without a
 * scheme is taken as `http://`; a path after it is left out.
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
  } catch {
    return { ok: false, reason: `"${text}" is not an address.` };
  }
  if (url.protocol !== "http:") {
    return {
      ok: false,
      reason:
        "Only an address that starts with http:// is taken: the app answers on this machine without TLS.",
    };
  }
  if (!LOOPBACK.has(url.hostname)) {
    return {
      ok: false,
      reason:
        "Only an address on this machine is taken (127.0.0.1, localhost or [::1]): a session must not cross a network in the clear.",
    };
  }
  if (url.username || url.password) {
    return { ok: false, reason: "The address takes no user name or password." };
  }
  return { ok: true, address: url.origin };
}
