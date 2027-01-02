// A server of the owner's asked for something, in the background script (EH
// nHanced's LANraragi and qBittorrent, Shoko nHanced's Shoko): without the
// browser's cookies, its key in a header of the request and nowhere else, and
// what stood in the way in words that say neither the key nor the address.
import { Failure } from "./failure";

/** How long a server may take to answer, in ms. */
const REQUEST_TIME = 30_000;

/** An address of the server's own, below the one the owner gave. */
export function below(url: string, path: string): string {
  const { origin, pathname } = new URL(url);
  return `${origin}${pathname.replace(/\/+$/, "")}${path}`;
}

/** What the server answers with where it has no such thing (404). */
export const NOT_THERE = Symbol("not there");

/** What is asked of a server: who it is, where, and its key's header. */
type Ask = {
  name: string;
  url: string;
  path: string;
  headers: Record<string, string>;
};

/**
 * One request to the server `name`, at the address `url`: its status and its
 * words. With a `form` it is a POST of it, else a GET. `headers` carry its key,
 * which is for the address the owner gave and no other, so that no redirect is
 * followed. A `Failure` says what stood in the way.
 */
export async function askServer({
  name,
  url,
  path,
  headers,
  form,
}: Ask & { form?: FormData | URLSearchParams }): Promise<{
  status: number;
  text: string;
}> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(below(url, path), {
      ...(form && { method: "POST", body: form }),
      headers,
      credentials: "omit",
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIME),
    });
    text = await response.text();
  } catch (error) {
    throw new Failure(
      error instanceof DOMException && error.name === "TimeoutError"
        ? `Timed out waiting for ${name}.`
        : `Could not reach ${name}.`,
    );
  }
  if (
    response.type === "opaqueredirect" ||
    (response.status >= 300 && response.status < 400)
  )
    throw new Failure("The address leads on to another one. Give the one it leads to.");
  return { status: response.status, text };
}

/**
 * What a server answers of `path`, read as JSON: null where it is none,
 * `NOT_THERE` where the server has no such thing and `orNotThere` says that
 * this is an answer; `refused` is what is said where the key is refused.
 */
export async function getJson({
  headers,
  refused,
  orNotThere = false,
  ...ask
}: Ask & { refused: string; orNotThere?: boolean }): Promise<unknown> {
  const { status, text } = await askServer({
    ...ask,
    headers: { Accept: "application/json", ...headers },
  });
  if (status === 401) throw new Failure(refused);
  if (status === 404 && orNotThere) return NOT_THERE;
  if (status < 200 || status >= 300)
    throw new Failure(`${ask.name} responded with HTTP ${status}.`);
  return parsed(text);
}

/** `text` read as JSON, null where it is none. */
export function parsed(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
