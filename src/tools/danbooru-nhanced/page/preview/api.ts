// Asking Danbooru's API from its page, as the page itself asks it, which is
// the user script's way: the content script's own `fetch`, with the site's
// cookies (`credentials: "same-origin"`), and for anything but a GET the
// token of the page's CSRF meta, which Rails checks against the session.
//
// In an MV3 content script, Firefox makes that `fetch` with the page's
// origin: the site's session cookie goes along, `Origin` is the site's own
// and `Sec-Fetch-Site` is `same-origin`, so Rails takes a write as it takes
// the page's. That was measured in Firefox 162 against a stand-in that
// checks a write as Rails does (#46); `content.fetch`, MV2's way, is not
// there in MV3. Nothing of the session is read: the cookie is the browser's
// to send, and the token is the page's own.

/** What Danbooru said to a request it did not take, in its own words where it gave any. */
export class DanbooruError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "DanbooruError";
  }
}

export type Method = "GET" | "POST" | "DELETE";

/** The page's CSRF token, which Danbooru puts into its `<meta name="csrf-token">`. */
export const csrfToken = (): string =>
  document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";

/** Danbooru's words for a refusal: its `message`, or its `reason`. */
function saidIn(data: unknown): string | null {
  if (typeof data !== "object" || data === null) return null;
  const { message, reason } = data as { message?: unknown; reason?: unknown };
  if (typeof message === "string" && message) return message;
  if (typeof reason === "string" && reason) return reason;
  return null;
}

/**
 * Ask the site's API at `path`, with `params` in its query, and give back
 * what it answered (null for nothing). A refusal is thrown as a
 * `DanbooruError`, with the site's words.
 */
export async function api(
  path: string,
  {
    method = "GET",
    params = {},
  }: { method?: Method; params?: Record<string, string | number> } = {},
): Promise<unknown> {
  const url = new URL(path, location.origin);
  for (const [key, value] of Object.entries(params))
    url.searchParams.set(key, String(value));
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET") headers["X-CSRF-Token"] = csrfToken();
  const response = await fetch(url, { method, headers, credentials: "same-origin" });
  const data: unknown =
    response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok)
    throw new DanbooruError(
      saidIn(data) ?? `Request failed (${response.status})`,
      response.status,
    );
  return data;
}

/** How the preview asks the site: `api`, or a stand-in of a test. */
export type Ask = typeof api;
