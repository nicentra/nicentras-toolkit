// What Mozilla's add-on site (addons.mozilla.org) has of a version of the
// extension, asked with the key a release signs with. Mozilla signs a version
// once, so a release's run asks before it has a build signed: where the site
// has the version already, signed, the run takes that build; where the
// version waits there for approval, the run waits as the signing does, and
// then says so; where the site has no such version, the build is to be signed
// (#36).
//
// The API is the one web-ext signs with (`node_modules/web-ext/lib/util/
// submit-addon.js`), addons-server's v5:
// https://mozilla.github.io/addons-server/topics/api/addons.html#version-detail
// https://mozilla.github.io/addons-server/topics/api/auth.html
import { createHash, createHmac, randomUUID } from "node:crypto";

/** Where the API is: web-ext's `AMO_BASE_URL`. */
export const AMO_API = "https://addons.mozilla.org/api/v5/";
/** How long a token of the API is good for: at most five minutes, which web-ext takes too. */
const TOKEN_LIFE = 300;
/** What to do where Mozilla could not tell: ask again, by the release run's failed jobs. */
const AGAIN = "Start the run's failed jobs again later.";
/** How long one request may take. */
const REQUEST_TIME = 60_000;

/** The key of the add-on site's API: web-ext's `--api-key` and `--api-secret`. */
export interface Key {
  issuer: string;
  secret: string;
}

/** What the add-on site has of a version. */
export type Standing =
  /** No such version: it is to be signed. */
  | { state: "absent" }
  /** Approved, so its file is signed: where it is, and its SHA-256 in hex. */
  | { state: "signed"; file: URL; sha256: string; page: string | undefined }
  /** There, its file waiting for approval ("Awaiting Review"). */
  | { state: "waiting"; page: string | undefined }
  /** There, its file disabled: rejected by a review, or disabled since. */
  | { state: "disabled"; page: string | undefined };

/** What stops a release's run, in words that say what to do. */
export class Failure extends Error {}

function base64url(data: string | Buffer) {
  return Buffer.from(data).toString("base64url");
}

/**
 * A token of the API for one request: a JWT signed with the key's secret
 * (HMAC-SHA256), naming the key (`iss`), with a nonce (`jti`) and its times
 * in seconds.
 */
export function apiToken(key: Key, now = Date.now(), nonce: string = randomUUID()) {
  const issued = Math.floor(now / 1000);
  const head = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(
    JSON.stringify({
      iss: key.issuer,
      jti: nonce,
      iat: issued,
      exp: issued + TOKEN_LIFE,
    }),
  );
  const signature = createHmac("sha256", key.secret).update(`${head}.${body}`).digest();
  return `${head}.${body}.${base64url(signature)}`;
}

/** The address of a version of an add-on, by its number (the `v` asks by number). */
export function versionAddress(id: string, version: string) {
  return new URL(`addons/addon/${id}/versions/v${version}/`, AMO_API);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** What the add-on site said of a refusal, where it said something short. */
function detailOf(body: unknown) {
  const detail = isObject(body) ? body.detail : undefined;
  return typeof detail === "string" && detail.length <= 200 ? `: ${detail}` : "";
}

/**
 * What an answer of the add-on site about `version` says: its HTTP status and
 * its body read as JSON (`undefined` where it is none). An answer it cannot
 * tell is a `Failure`, never "absent": a version that is there is not signed
 * again.
 */
export function standingOf(version: string, status: number, body: unknown): Standing {
  if (status === 404) return { state: "absent" };
  if (status === 401 || status === 403) {
    throw new Failure(
      `Mozilla's add-on site refused the key (${status}${detailOf(body)}): AMO_JWT_ISSUER and AMO_JWT_SECRET are to be a key of the add-on's owner, made at https://addons.mozilla.org/developers/addon/api/key/.`,
    );
  }
  if (status !== 200) {
    throw new Failure(
      `Mozilla's add-on site answered ${status} when asked for ${version}${detailOf(body)}. ${AGAIN}`,
    );
  }
  const unknown = (why: string) =>
    new Failure(
      `Mozilla's add-on site gave an answer about ${version} that the run does not understand: ${why}. Nothing was signed; look at the version on the add-on site.`,
    );
  if (!isObject(body)) throw unknown("it is no version");
  if (body.version !== version) {
    throw unknown(`it is about ${JSON.stringify(body.version)}`);
  }
  const page = typeof body.edit_url === "string" ? body.edit_url : undefined;
  const { file } = body;
  if (!isObject(file)) throw unknown("the version has no file");
  switch (file.status) {
    case "unreviewed":
      return { state: "waiting", page };
    case "disabled":
      return { state: "disabled", page };
    case "public":
      break;
    default:
      throw unknown(`its file is ${JSON.stringify(file.status)}`);
  }
  let address: URL;
  try {
    address = new URL(String(file.url));
  } catch {
    throw unknown("its file has no address");
  }
  // The key goes to the add-on site alone.
  if (address.origin !== new URL(AMO_API).origin) {
    throw unknown(`its file is at ${address.origin}`);
  }
  const hash =
    typeof file.hash === "string" ? /^sha256:([0-9a-f]{64})$/.exec(file.hash) : null;
  if (!hash?.[1]) throw unknown("its file has no SHA-256");
  return { state: "signed", file: address, sha256: hash[1], page };
}

/** How a release's run asks the add-on site. */
export interface Asking {
  /** The add-on's id: `browser_specific_settings.gecko.id`. */
  id: string;
  version: string;
  key: Key;
  /** How long a version waiting for approval is waited for, in milliseconds. */
  waitFor: number;
  /** How long between two questions while it waits, in milliseconds. */
  every?: number;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  say?: (line: string) => void;
}

/** What a release's run goes on with. */
export type Found =
  /** The add-on site has no such version: the build is to be signed. */
  | { state: "absent" }
  /** The signed build, and the name the add-on site gives it. */
  | { state: "signed"; name: string; bytes: Uint8Array };

/** The name a signed build is saved under: the add-on site's, where it is a plain one. */
function nameOf(file: URL, version: string) {
  let name = "";
  try {
    name = decodeURIComponent(file.pathname.split("/").pop() ?? "");
  } catch {
    // A name that is no name: the fallback below.
  }
  return /^[\w.+-]+\.xpi$/.test(name) ? name : `signed-${version}.xpi`;
}

/**
 * Ask the add-on site for the version, waiting while it waits for approval,
 * and take its signed build where it has one. Throws a `Failure` where the run
 * cannot go on: the version is still waiting once `waitFor` is up, its file is
 * disabled, or an answer is not understood.
 */
export async function pickUp(asking: Asking): Promise<Found> {
  const {
    id,
    version,
    key,
    waitFor,
    every = 15_000,
    fetch: get = fetch,
    now = Date.now,
    sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
    say = console.log,
  } = asking;

  const request = async (address: URL) => {
    try {
      return await get(address, {
        headers: { Authorization: `JWT ${apiToken(key, now())}` },
        signal: AbortSignal.timeout(REQUEST_TIME),
      });
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      throw new Failure(
        `Mozilla's add-on site could not be reached (${why}). ${AGAIN}`,
      );
    }
  };
  const ask = async () => {
    const answer = await request(versionAddress(id, version));
    let body: unknown;
    try {
      body = await answer.json();
    } catch {
      body = undefined;
    }
    return standingOf(version, answer.status, body);
  };

  const until = now() + waitFor;
  let standing = await ask();
  if (standing.state === "waiting" && waitFor > 0) {
    say(
      `${version} is on Mozilla's add-on site, waiting for approval: waiting for it up to ${duration(waitFor)}.`,
    );
  }
  while (standing.state === "waiting") {
    const left = until - now();
    if (left <= 0) {
      throw new Failure(
        `${version} is on Mozilla's add-on site, waiting for approval${waitFor > 0 ? ` still after ${duration(waitFor)} more` : ""}. A review by hand can take a day or longer. Once its page says it is approved${standing.page ? ` (${standing.page})` : ""}, start the run's failed jobs again: the run then takes the signed build from there.`,
      );
    }
    await sleep(Math.min(every, left));
    standing = await ask();
  }

  switch (standing.state) {
    case "absent":
      return standing;
    case "disabled":
      throw new Failure(
        `${version} is on Mozilla's add-on site, but its file is disabled: a review rejected it, or it was disabled since${standing.page ? ` (${standing.page})` : ""}. Mozilla signs a version once, so this release has no signed build: put right what was refused and release the next version.`,
      );
    case "signed":
      break;
  }

  const answer = await request(standing.file);
  if (!answer.ok) {
    throw new Failure(
      `Mozilla's add-on site has ${version} signed, but answered ${answer.status} for its file. ${AGAIN}`,
    );
  }
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await answer.arrayBuffer());
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Failure(
      `The signed build of ${version} did not download (${why}). ${AGAIN}`,
    );
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (sha256 !== standing.sha256) {
    throw new Failure(
      `The file downloaded for ${version} is not the one Mozilla's add-on site names: its SHA-256 differs. ${AGAIN}`,
    );
  }
  return { state: "signed", name: nameOf(standing.file, version), bytes };
}

/** A time in words, in minutes where it is a minute or more. */
function duration(ms: number) {
  const count = Math.round(ms / 60_000);
  if (count < 1) return `${Math.round(ms / 1000)} seconds`;
  return count === 1 ? "a minute" : `${count} minutes`;
}
