// Media Toolkit's routes for this extension, as media-toolkit#387 has them
// (protocol 1), and what each answer comes to.
//
// What is sent may hold a session. It goes into the request's body and nowhere
// else: no outcome carries anything that was sent.
import type { SentCookie } from "./session";

/** The version of the contract this extension speaks. */
export const PROTOCOL = 1;

export type Connection = { address: string; token: string };

/** What stands between the extension and the app, whatever was asked. */
export type Problem =
  /** No token was given yet. */
  | { kind: "unset" }
  /** Firefox does not let the extension call the address. Nothing was asked. */
  | { kind: "noLeave" }
  /** Nothing answers at the address. */
  | { kind: "unreachable" }
  /** Something answers, but not in time. */
  | { kind: "slow" }
  /** The app does not take the token (401), in its words. */
  | { kind: "token"; detail: string }
  /** What answers is not Media Toolkit, or one without the extension's routes. */
  | { kind: "notApp" }
  /** It is Media Toolkit, speaking another version of the contract. */
  | { kind: "protocol"; protocol: number }
  /** An answer that is not what the contract says. */
  | { kind: "garbled" }
  /** Any other answer, with the app's `detail` where it gave one. */
  | { kind: "failed"; status: number; detail: string | null };

export type Outcome<T> =
  | { kind: "ok"; value: T }
  /** The app said no to this request (400, 409), and why. */
  | { kind: "refused"; status: number; detail: string }
  | Problem;

export type Hello = { app: "media-toolkit"; protocol: number };

export type ListedSite = {
  site: string;
  /** Its cookies come from its own cookie file: "Send sessions" sends it. */
  wanted: boolean;
  /** When the app last got a session of it, in seconds. */
  saved: number | null;
  /** The names of the values of the page's local storage the app wants. */
  storage: string[];
  /**
   * Those of them the session the app keeps came without, in the order of
   * `storage`: none where nothing lacks, where no session is kept, and where
   * the extension did not send the session kept. Null where the app does not
   * say it, as one older than the field (#37).
   */
  missing: string[] | null;
  /** Whether the app can ask the site who is signed in. */
  checks: boolean;
};

export type SentSession = {
  userAgent: string;
  cookies: SentCookie[];
  storage: Record<string, string>;
};

export type Kept = { cookies: number; saved: number | null; missing: string[] };

export type Checked = {
  /** Whether the site takes the session; null where it could not be told. */
  signedIn: boolean | null;
  /** The account's handle, where it signs in. */
  as: string | null;
  /** Why not, or why it could not be told, in the app's words. */
  detail: string | null;
};

/** Whether the address and the token are right. */
export async function hello(connection: Connection): Promise<Outcome<Hello>> {
  const outcome = await call(connection, "GET", "/api/extension/hello", {
    seconds: 10,
  });
  if (outcome.kind !== "ok") return outcome;
  const body = outcome.value;
  if (!isObject(body) || body.app !== "media-toolkit") return { kind: "notApp" };
  if (body.protocol !== PROTOCOL) {
    return typeof body.protocol === "number"
      ? { kind: "protocol", protocol: body.protocol }
      : { kind: "notApp" };
  }
  return { kind: "ok", value: { app: "media-toolkit", protocol: PROTOCOL } };
}

/** The sites the app can use a session for, the wanted ones first. */
export async function listSites(
  connection: Connection,
): Promise<Outcome<ListedSite[]>> {
  const outcome = await call(connection, "GET", "/api/extension/sites", {
    seconds: 10,
  });
  if (outcome.kind !== "ok") return outcome;
  const body = outcome.value;
  if (!isObject(body) || !Array.isArray(body.sites)) return { kind: "garbled" };
  const sites = body.sites.map(listedSite);
  return sites.every((site) => site !== null)
    ? { kind: "ok", value: sites }
    : { kind: "garbled" };
}

/** Hand the app a site's session, which takes the place of the one it had. */
export async function putSession(
  connection: Connection,
  site: string,
  session: SentSession,
): Promise<Outcome<Kept>> {
  const path = `/api/extension/sessions/${encodeURIComponent(site)}`;
  const outcome = await call(connection, "PUT", path, {
    body: session,
    seconds: 30,
  });
  if (outcome.kind !== "ok") return outcome;
  const body = outcome.value;
  if (!isObject(body) || typeof body.cookies !== "number" || !isNames(body.missing)) {
    return { kind: "garbled" };
  }
  return {
    kind: "ok",
    value: {
      cookies: body.cookies,
      saved: typeof body.saved === "number" ? body.saved : null,
      missing: body.missing,
    },
  };
}

/** Have the app ask the site who is signed in with the session it keeps. */
export async function checkSession(
  connection: Connection,
  site: string,
): Promise<Outcome<Checked>> {
  const path = `/api/extension/sessions/${encodeURIComponent(site)}/check`;
  const outcome = await call(connection, "POST", path, { seconds: 60 });
  if (outcome.kind !== "ok") return outcome;
  const body = outcome.value;
  if (
    !isObject(body) ||
    !(typeof body.signedIn === "boolean" || body.signedIn === null)
  ) {
    return { kind: "garbled" };
  }
  return {
    kind: "ok",
    value: {
      signedIn: body.signedIn,
      as: typeof body.as === "string" && body.as ? body.as : null,
      detail: typeof body.detail === "string" && body.detail ? body.detail : null,
    },
  };
}

/** One request to the app, and what its answer comes to before its body is read. */
async function call(
  connection: Connection,
  method: "GET" | "PUT" | "POST",
  path: string,
  { body, seconds }: { body?: unknown; seconds: number },
): Promise<Outcome<unknown>> {
  let response: Response;
  try {
    response = await fetch(new URL(path, connection.address), {
      method,
      headers: {
        Authorization: `Bearer ${connection.token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      // oxlint-disable-next-line unicorn/no-invalid-fetch-options -- the method is the caller's, and a GET is asked without a body, so it sends none
      body: body === undefined ? undefined : JSON.stringify(body),
      // Nothing of the browser's own goes along, nothing is kept of the
      // answer, and a session is never carried on to where a redirect points.
      credentials: "omit",
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(seconds * 1000),
    });
  } catch (error) {
    return error instanceof DOMException && error.name === "TimeoutError"
      ? { kind: "slow" }
      : { kind: "unreachable" };
  }

  const answer: unknown = await response.json().catch(() => undefined);
  const detail =
    isObject(answer) && typeof answer.detail === "string" ? answer.detail : null;
  switch (response.status) {
    case 200:
      return { kind: "ok", value: answer };
    case 401:
      return detail === null ? { kind: "notApp" } : { kind: "token", detail };
    case 400:
    case 409:
      return detail === null
        ? { kind: "failed", status: response.status, detail }
        : { kind: "refused", status: response.status, detail };
    case 0:
    case 404:
      // A redirect, or no such route: not the app, or not one that takes
      // sessions from this extension.
      return { kind: "notApp" };
    default:
      return { kind: "failed", status: response.status, detail };
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNames(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((name) => typeof name === "string");
}

/** A site as the app lists it, or null where it is not what the contract says. */
function listedSite(value: unknown): ListedSite | null {
  if (
    !isObject(value) ||
    typeof value.site !== "string" ||
    typeof value.wanted !== "boolean" ||
    !(value.saved === null || typeof value.saved === "number") ||
    !isNames(value.storage) ||
    !(value.missing === undefined || isNames(value.missing)) ||
    typeof value.checks !== "boolean"
  ) {
    return null;
  }
  return {
    site: value.site,
    wanted: value.wanted,
    saved: value.saved,
    storage: value.storage,
    missing: value.missing ?? null,
    checks: value.checks,
  };
}
