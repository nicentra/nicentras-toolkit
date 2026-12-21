// Transmission's RPC, as the user script speaks it (`transmissionCall`), in
// the background script: the page of a site may not reach an `http://`
// address, and the password stays here. JSON-RPC 2.0 where Transmission's
// RPC is of version 6 or more (Transmission 4.1), else the old protocol with
// its kebab-case names; the session id that Transmission hands out with a
// 409, kept per address; Basic authentication where a user name or a
// password is set. The password goes into the `Authorization` header and
// nowhere else: no error says anything of the settings.
import { browser } from "wxt/browser";
import type { Transmission } from "./settings";

/** What went wrong, in words that may be said wherever the asking came from. */
export class Failure extends Error {
  override name = "Failure";
}

/** How long one request may take, in ms, as the script's requests. */
const REQUEST_TIME = 30_000;

/**
 * What is known of each address: the session id Transmission handed out,
 * and whether it speaks JSON-RPC 2.0, which is null until it is known.
 */
type Session = { token: string; jsonrpc: boolean | null };

const sessions = new Map<string, Session>();
let lastId = 0;

/** The result of an RPC call, with snake_case keys. */
export type Result = Record<string, unknown>;

/**
 * Call `method` with snake_case names of the method and its parameters,
 * translated to the old protocol's kebab-case where Transmission speaks
 * that, and give its result with snake_case keys.
 */
export async function rpc(
  settings: Transmission,
  method: string,
  params: Record<string, unknown> = {},
): Promise<Result> {
  const { url, username, password } = settings;
  let session = sessions.get(url);
  if (!session) {
    session = { token: "", jsonrpc: null };
    sessions.set(url, session);
  }

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (username || password)
    headers.Authorization = `Basic ${bytesToBase64(new TextEncoder().encode(`${username}:${password}`))}`;

  for (let attempt = 0; attempt < 3; attempt++) {
    if (session.token) headers["X-Transmission-Session-Id"] = session.token;
    const payload = session.jsonrpc
      ? { jsonrpc: "2.0", method, params, id: ++lastId }
      : {
          method: method.replaceAll("_", "-"),
          arguments: renameKeys(params, "_", "-"),
        };
    const response = await post(url, headers, JSON.stringify(payload));

    if (response.status === 409) {
      session.token = response.headers.get("X-Transmission-Session-Id") ?? "";
      if (!session.token)
        throw new Failure("Transmission did not return a session id.");
      session.jsonrpc ??=
        Number.parseInt(
          response.headers.get("X-Transmission-Rpc-Version") ?? "0",
          10,
        ) >= 6;
      continue;
    }
    if (response.status === 401)
      throw new Failure("Transmission rejected the username or password.");
    if (response.status === 403)
      throw new Failure(
        "Transmission refused the request (HTTP 403); check its RPC whitelist.",
      );
    if (response.status !== 200)
      throw new Failure(`Transmission responded with HTTP ${response.status}.`);

    let answer: unknown;
    try {
      answer = JSON.parse(await response.text());
    } catch {
      throw new Failure("Transmission returned invalid JSON; check the RPC URL.");
    }
    if (typeof answer !== "object" || answer === null)
      throw new Failure("Transmission returned invalid JSON; check the RPC URL.");
    if ("jsonrpc" in answer) {
      const { error, result } = answer as { error?: unknown; result?: unknown };
      if (error) throw new Failure(jsonRpcError(error));
      return isObject(result) ? result : {};
    }
    session.jsonrpc ??= false;
    const { result, arguments: args } = answer as {
      result?: unknown;
      arguments?: unknown;
    };
    if (result !== "success") throw new Failure(`Transmission: ${String(result)}`);
    return isObject(args) ? renameKeys(args, "-", "_") : {};
  }
  throw new Failure("Transmission kept rejecting the session id.");
}

/** Whether Transmission at `url` was last found to speak JSON-RPC 2.0, not the old protocol. */
export function speaksJsonRpc(url: string): boolean {
  return sessions.get(url)?.jsonrpc === true;
}

/** One request to Transmission, without the browser's cookies: its authentication is the header. */
async function post(
  url: string,
  headers: Record<string, string>,
  body: string,
): Promise<Response> {
  try {
    return await fetch(url, {
      method: "POST",
      headers,
      body,
      credentials: "omit",
      signal: AbortSignal.timeout(REQUEST_TIME),
    });
  } catch (error) {
    throw new Failure(
      error instanceof DOMException && error.name === "TimeoutError"
        ? "Timed out waiting for Transmission."
        : "Could not reach Transmission.",
    );
  }
}

/** What a JSON-RPC error says: Transmission's own words, else the protocol's. */
function jsonRpcError(error: unknown): string {
  if (isObject(error)) {
    const { data, message } = error;
    if (isObject(data) && typeof data.error_string === "string" && data.error_string)
      return data.error_string;
    if (typeof message === "string" && message) return message;
  }
  return "Transmission returned an error.";
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The object with `from` in its keys written as `to`, as the old protocol names them. */
export function renameKeys(
  object: Record<string, unknown>,
  from: string,
  to: string,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(object).map(([key, value]) => [key.replaceAll(from, to), value]),
  );
}

/** Bytes in base64, a slice at a time, so that a large torrent fits in a call. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}

/**
 * What a Transmission address is taken as: an `http://` or `https://`
 * address, with no user name or password in it, which have fields of their
 * own. An empty one is the default, as the script's settings keep it.
 */
export function takeAddress(
  typed: string,
  fallback: string,
): { ok: true; url: string } | { ok: false; reason: string } {
  const trimmed = typed.trim();
  if (!trimmed) return { ok: true, url: fallback };
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return {
      ok: false,
      reason: `"${trimmed}" is no address: type one such as ${fallback}.`,
    };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    return { ok: false, reason: "Only an http:// or https:// address is taken." };
  if (url.username || url.password)
    return {
      ok: false,
      reason:
        "Give the user name and the password in their own fields, not in the address.",
    };
  return { ok: true, url: trimmed };
}

/**
 * The leave Firefox gives to reach Transmission at `url`: its host, at any
 * port. The default address is under Media Toolkit's `http://localhost/*`,
 * which the manifest has; any other is an optional host permission. None for
 * an address that is not taken.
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

/** Whether Firefox lets the extension reach Transmission at `url`. */
export async function mayReach(url: string): Promise<boolean> {
  const origins = leaveFor(url);
  if (!origins) return false;
  try {
    return await browser.permissions.contains({ origins });
  } catch {
    return false;
  }
}
