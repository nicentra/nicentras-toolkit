// A server of the owner's asked for something, in the background script (EH
// nHanced's LANraragi, Shoko nHanced's Shoko): with GET, without the browser's
// cookies, its key in a header of the request and nowhere else, and what stood
// in the way in words that say neither the key nor the address.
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

/**
 * What the server `name`, at the address `url`, answers of `path`, read as
 * JSON: null where it is none, `NOT_THERE` where the server has no such thing
 * and `orNotThere` says that this is an answer. `headers` carry its key, which
 * is for the address the owner gave and no other, so that no redirect is
 * followed; `refused` is what is said where it is refused. A `Failure` says
 * what stood in the way.
 */
export async function getJson({
  name,
  url,
  path,
  headers,
  refused,
  orNotThere = false,
}: {
  name: string;
  url: string;
  path: string;
  headers: Record<string, string>;
  refused: string;
  orNotThere?: boolean;
}): Promise<unknown> {
  let response: Response;
  let answer: unknown;
  try {
    response = await fetch(below(url, path), {
      headers: { Accept: "application/json", ...headers },
      credentials: "omit",
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIME),
    });
    answer = response.ok ? parsed(await response.text()) : null;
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
  if (response.status === 401) throw new Failure(refused);
  if (response.status === 404 && orNotThere) return NOT_THERE;
  if (!response.ok)
    throw new Failure(`${name} responded with HTTP ${response.status}.`);
  return answer;
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
