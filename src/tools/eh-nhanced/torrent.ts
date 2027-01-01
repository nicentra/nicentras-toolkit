// A gallery's torrent sent to Transmission, as the user script sends it
// (`sendTorrentToTransmission`), in the background script, which may do what
// the site's page may not: download from the tracker with the browser's
// cookies, ask the site's API, and reach Transmission on `http://`.
//
// The page asks, with the torrent's address, the gallery and the page's
// heading; it hears each step and how it ended, in words, and nothing of the
// settings. What it sends is read from the site's page, which a script of
// the page can change: the listener takes only an address of the tracker's
// form (`isTorrentAddress`), and only a torrent of the gallery the page names
// is downloaded, which the site's API tells (`sendTorrent`).
import { browser } from "wxt/browser";
import { keptAwake } from "@/background/awake";
import { noteSent, SENT } from "./sent";
import * as settings from "./settings";
import { API } from "./site";
import {
  bytesToBase64,
  Failure,
  mayReach,
  type Result,
  rpc,
  speaksJsonRpc,
} from "./transmission";

/** The tracker the torrents are downloaded from. */
export const TRACKER = "https://ehtracker.org";

/** The leave to download from the tracker, a host permission of the manifest. */
export const TRACKER_ORIGINS = [`${TRACKER}/*`];

/** The cookie store of the tabs in no container and no private window. */
export const DEFAULT_STORE = "firefox-default";

/** The most that is taken of the page's heading: far more than a gallery's title. */
export const MOST_HEADING = 1_000;

/** How long the download and the API may take, in ms, as the script's requests. */
const REQUEST_TIME = 30_000;

/** What the page asks to send. */
export type TorrentAsk = {
  /** The torrent's address, as the page links it. */
  url: string;
  /** The gallery's id. */
  gid: string;
  /** The gallery's token. */
  token: string;
  /** The page's heading, the gallery's title, for where the API gives none. */
  heading: string;
};

/** A gallery's id: digits. */
export const isGid = (value: unknown): value is string =>
  typeof value === "string" && /^\d{1,10}$/.test(value);

/** A gallery's token, as the site writes it: ten hexadecimal digits. */
export const isToken = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{10}$/.test(value);

/**
 * The gallery's number and the torrent's hash in an address of a torrent of
 * the tracker: `https://ehtracker.org/get/<gid>/<key>/<hash>.torrent`, with
 * nothing after. The number is that of the gallery the torrent was added to,
 * or of its first version (#103).
 */
function torrentAt(url: string): { gid: string; hash: string } | null {
  const [, gid, hash] =
    /^https:\/\/ehtracker\.org\/get\/(\d{1,10})\/[\w-]{1,100}\/([0-9a-f]{40})\.torrent$/i.exec(
      url,
    ) ?? [];
  return gid && hash ? { gid, hash: hash.toLowerCase() } : null;
}

/** Whether `url` has the form of a torrent of the tracker, whosever it is. */
export const isTorrentAddress = (url: unknown): url is string =>
  typeof url === "string" && torrentAt(url) !== null;

/**
 * Send the torrent at `ask.url` to Transmission, saying each step, and give
 * what came of it in words; a `Failure` says what stood in the way. The
 * torrent is downloaded with the cookies of the tabs outside containers,
 * where the owner is signed in to the site: a tab of another store (a
 * container, a private window) asks for nothing to be sent.
 *
 * Only a torrent of the gallery that `ask` names is downloaded: one whose
 * address has the gallery's number, or whose hash the site's API lists for
 * the gallery. Where the API does not answer, the number alone decides.
 *
 * Once Transmission has the torrent, the gallery is written down as sent,
 * also where it had it before.
 */
export async function sendTorrent(
  ask: TorrentAsk,
  { store, step }: { store: string | undefined; step: (words: string) => void },
): Promise<string> {
  if (store !== DEFAULT_STORE)
    throw new Failure(
      "Not sent: the extension downloads a torrent with the cookies of the tabs outside containers and private windows. Send it from such a tab.",
    );
  const transmission = await settings.getTransmission();
  if (!(await mayReach(transmission.url)))
    throw new Failure(
      "Not sent: the extension may not reach Transmission's address yet. Allow it in EH nHanced's settings, under Transmission.",
    );
  if (!(await mayDownload()))
    throw new Failure(
      "Not sent: Firefox does not let the extension download from ehtracker.org. Allow it in EH nHanced's settings.",
    );

  const torrent = torrentAt(ask.url);
  const asked = askGallery(ask.gid, ask.token);
  if (torrent?.gid !== ask.gid) {
    step("Checking whose torrent it is…");
    const gallery = await asked;
    if (!gallery)
      throw new Failure(
        "Not sent: the torrent's address names another gallery, and the site's API did not say whether the torrent is this one's too. Try again later.",
      );
    if (!torrent || !gallery.hashes.includes(torrent.hash))
      throw new Failure(
        "Not sent: this is a torrent of another gallery. The site's API does not list it for this one.",
      );
  }

  step("Downloading torrent…");
  const [bytes, gallery] = await Promise.all([download(ask.url), asked]);
  const title = gallery?.title || ask.heading.trim();
  if (!title) throw new Failure("Could not determine the gallery title.");

  step("Adding to Transmission…");
  const params: Record<string, unknown> = { metainfo: bytesToBase64(bytes) };
  if (transmission.downloadDir) params.download_dir = transmission.downloadDir;
  const result = await rpc(transmission, "torrent_add", params);
  const duplicate = torrentOf(result.torrent_duplicate);
  const added = torrentOf(result.torrent_added);
  if (duplicate || added) await remember(ask.gid);
  if (duplicate) return `Already in Transmission as "${duplicate.name}".`;
  if (!added) throw new Failure("Transmission did not report the added torrent.");

  const name = torrentTargetName(title, ask.gid, ask.token, added.name);
  if (added.name === name) return `Added as "${name}".`;
  step("Renaming…");
  try {
    await rpc(transmission, "torrent_rename_path", {
      ids: [added.id],
      path: added.name,
      name,
    });
  } catch (error) {
    return `Added as "${added.name}", but renaming failed: ${wordsOf(error)}`;
  }
  return `Added as "${name}".`;
}

/**
 * Write down that the gallery was sent, and make room where there are too
 * many, which nothing waits for. The torrent is in Transmission either way:
 * where the storage refuses, the gallery has no mark.
 */
async function remember(gid: string): Promise<void> {
  try {
    await noteSent(gid);
    void keptAwake(() => SENT.trim()).catch(() => undefined);
  } catch {
    // Nothing to say: the sending itself went through.
  }
}

/**
 * Ask Transmission for its version, as the script's "Test connection" does,
 * and say what it answered: connected, and in which protocol, or what stood
 * in the way.
 */
export async function testTransmission(): Promise<{
  connected: boolean;
  words: string;
}> {
  const transmission = await settings.getTransmission();
  if (!(await mayReach(transmission.url)))
    return {
      connected: false,
      words: "The extension may not reach that address yet: allow it first.",
    };
  try {
    const { version } = await rpc(transmission, "session_get", { fields: ["version"] });
    const named = [
      "Connected to Transmission",
      typeof version === "string" ? version : "",
    ]
      .filter(Boolean)
      .join(" ");
    const protocol = speaksJsonRpc(transmission.url) ? "JSON-RPC" : "legacy RPC";
    return { connected: true, words: `${named} (${protocol}).` };
  } catch (error) {
    return { connected: false, words: wordsOf(error) };
  }
}

/** What an error says where it may be said: a `Failure`'s words, and nothing of any other. */
export function wordsOf(error: unknown): string {
  return error instanceof Failure
    ? error.message
    : "Something went wrong in the extension.";
}

/** A torrent as Transmission reports it, added or there already. */
function torrentOf(value: Result[string]): { id: number; name: string } | null {
  if (typeof value !== "object" || value === null) return null;
  const { id, name } = value as { id?: unknown; name?: unknown };
  return typeof id === "number" && typeof name === "string" ? { id, name } : null;
}

/** Whether Firefox lets the extension download from the tracker, which the owner can take away. */
async function mayDownload(): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins: TRACKER_ORIGINS });
  } catch {
    return false;
  }
}

/**
 * The torrent, downloaded with the browser's cookies, as the script's
 * request does, a redirect followed: the link the site gives a signed-in
 * account downloads only with the sign-in. No word says its address, which
 * has the account's own key.
 */
async function download(url: string): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetch(url, {
      credentials: "include",
      redirect: "follow",
      signal: AbortSignal.timeout(REQUEST_TIME),
    });
  } catch (error) {
    throw new Failure(
      error instanceof DOMException && error.name === "TimeoutError"
        ? "ehtracker.org did not answer in time."
        : "Could not reach ehtracker.org.",
    );
  }
  if (response.status !== 200)
    throw new Failure(`Torrent download failed (HTTP ${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // A torrent is a bencoded dictionary: it begins with "d".
  if (bytes[0] !== 0x64) throw new Failure("The downloaded file is not a torrent.");
  return bytes;
}

/** What the site's API says of a gallery. */
export type Gallery = {
  /** Its title, its references decoded, or nothing where the API gives none. */
  title: string;
  /** The hashes of its torrents, its outdated ones' too, in lower case. */
  hashes: string[];
};

/**
 * A gallery as the site's API says it (`gdata`), or null where the API did
 * not answer, or answered an error. Its title is the one the script names a
 * torrent after: the Japanese one, else the romanized one. Asked without the
 * browser's cookies.
 */
export async function askGallery(gid: string, token: string): Promise<Gallery | null> {
  try {
    const response = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        method: "gdata",
        gidlist: [[Number(gid), token]],
        namespace: 1,
      }),
      credentials: "omit",
      signal: AbortSignal.timeout(REQUEST_TIME),
    });
    const { gmetadata } = (await response.json()) as { gmetadata?: unknown };
    const [gallery] = Array.isArray(gmetadata) ? (gmetadata as unknown[]) : [];
    if (typeof gallery !== "object" || gallery === null || "error" in gallery)
      return null;
    const {
      title,
      title_jpn: titleJpn,
      torrents,
    } = gallery as { title?: unknown; title_jpn?: unknown; torrents?: unknown };
    const given = [titleJpn, title].find(
      (one): one is string => typeof one === "string" && one !== "",
    );
    return {
      title: decodeEntities(given ?? "").trim(),
      hashes: (Array.isArray(torrents) ? (torrents as unknown[]) : [])
        .map((torrent) => (torrent as { hash?: unknown } | null)?.hash)
        .filter((hash) => typeof hash === "string")
        .map((hash) => hash.toLowerCase()),
    };
  } catch {
    return null;
  }
}

/** The named references the site's titles are written with: those of HTML's escaping. */
const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

/**
 * Text with its character references decoded, without reading it as HTML:
 * a number (`&#39;`, `&#x27;`), or one of the names the site escapes with.
 * Another name is left as it is written.
 */
export function decodeEntities(text: string): string {
  return text.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (reference, name: string) => {
    if (!name.startsWith("#")) return NAMED[name] ?? reference;
    const code =
      name[1] === "x" || name[1] === "X"
        ? Number.parseInt(name.slice(2), 16)
        : Number.parseInt(name.slice(1), 10);
    const isCharacter =
      code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
    return isCharacter ? String.fromCodePoint(code) : "\ufffd";
  });
}

/**
 * Characters Windows does not allow in a file name, each written as its
 * full-width form instead (`/` is Transmission's separator of folders too).
 */
const FULLWIDTH: Record<string, string> = {
  "/": "／",
  "\\": "＼",
  ":": "：",
  "*": "＊",
  "?": "？",
  '"': "＂",
  "<": "＜",
  ">": "＞",
  "|": "｜",
};

/** A name Windows takes for a file, as the script makes it. */
export function sanitizeFileName(name: string): string {
  return (
    name
      .replace(/[/\\:*?"<>|]/g, (character) => FULLWIDTH[character] ?? character)
      // oxlint-disable-next-line no-control-regex -- the control characters are what is taken out
      .replace(/[\x00-\x1f]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[. ]+$/, "")
  );
}

/**
 * The name a torrent is given in Transmission: the gallery's title, its id
 * and its token, and the extension of the torrent's own name, as the script
 * names it.
 */
export function torrentTargetName(
  title: string,
  gid: string,
  token: string,
  torrentName: string,
): string {
  const extension = /\.(?=[a-z0-9]*[a-z])[a-z0-9]{2,5}$/i.exec(torrentName)?.[0] ?? "";
  return sanitizeFileName(`${title} [GID ${gid} GT ${token}]`) + extension;
}
