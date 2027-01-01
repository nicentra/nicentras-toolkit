// A gallery's torrent sent to Transmission, as the user script sends it
// (`sendTorrentToTransmission`), in the background script, which may do what
// the site's page may not: download from the tracker with the browser's
// cookies, ask the site's API, and reach Transmission on `http://`.
//
// The page asks, with the torrent's address, the gallery and the page's
// heading; it hears each step and how it ended, in words, and nothing of the
// settings. What it sends is read from the site's page, which a script of
// the page can change: the listener takes only an address of the form the
// sites' torrents have (`isTorrentAddress`), and only a torrent of the gallery the page names
// is downloaded, which the site's API tells (`sendTorrent`).
import { browser } from "wxt/browser";
import { keptAwake } from "@/background/awake";
import { mayReach } from "@/server/address";
import { askGallery } from "./gdata";
import { noteSent, SENT } from "./sent";
import * as settings from "./settings";
import {
  bytesToBase64,
  Failure,
  type Result,
  rpc,
  speaksJsonRpc,
} from "./transmission";

/**
 * The leave to download from the tracker, which serves E-Hentai's torrents, a
 * host permission of the manifest. ExHentai serves its own, under the leave
 * the content script has there.
 */
export const TRACKER_ORIGINS = ["https://ehtracker.org/*"];

/** The cookie store of the tabs in no container and no private window. */
export const DEFAULT_STORE = "firefox-default";

/** The most that is taken of the page's heading: far more than a gallery's title. */
export const MOST_HEADING = 1_000;

/** How long the download may take, in ms, as the script's requests. */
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

/** A torrent's address, read: who serves it, the gallery's number and the torrent's hash. */
type TorrentAt = { host: string; gid: string; hash: string };

/**
 * Read an address of a torrent, with nothing after it, as the sites write
 * them (seen signed in on both, 2027-01-01, #130):
 *
 * - E-Hentai: `https://ehtracker.org/get/<gid>/<key>/<hash>.torrent`
 * - ExHentai: `https://exhentai.org/torrent/<gid>/<key>/<hash>.torrent`
 *
 * That is the link's `href`. Its `onclick`, which a signed-in account is
 * given, has a step more, with the account's number and its own key:
 * `…/<key>/<number>-<key>/<hash>.torrent`. The gallery's number is that of
 * the gallery the torrent was added to, or of its first version (#103).
 */
function torrentAt(url: string): TorrentAt | null {
  const [, tracker, site, gid, hash] =
    /^https:\/\/(?:(ehtracker\.org)\/get|(exhentai\.org)\/torrent)\/(\d{1,10})\/(?:[\w-]{1,100}\/){1,2}([0-9a-f]{40})\.torrent$/i.exec(
      url,
    ) ?? [];
  const host = tracker ?? site;
  return host && gid && hash ? { host, gid, hash: hash.toLowerCase() } : null;
}

/** Whether `url` has the form of a torrent of the two sites, whosever it is. */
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
  const torrent = torrentAt(ask.url);
  if (!torrent) throw new Failure("Not sent: the link is no torrent of the site's.");
  const transmission = await settings.getTransmission();
  if (!(await mayReach(transmission.url)))
    throw new Failure(
      "Not sent: the extension may not reach Transmission's address yet. Allow it in EH nHanced's settings, under Transmission.",
    );
  if (!(await mayDownload(torrent.host)))
    throw new Failure(
      `Not sent: Firefox does not let the extension download from ${torrent.host}. Allow it in EH nHanced's settings.`,
    );

  const asked = askGallery(ask.gid, ask.token);
  if (torrent.gid !== ask.gid) {
    step("Checking whose torrent it is…");
    const gallery = await asked;
    if (!gallery)
      throw new Failure(
        "Not sent: the torrent's address names another gallery, and the site's API did not say whether the torrent is this one's too. Try again later.",
      );
    if (!gallery.hashes.includes(torrent.hash))
      throw new Failure(
        "Not sent: this is a torrent of another gallery. The site's API does not list it for this one.",
      );
  }

  step("Downloading torrent…");
  const [bytes, gallery] = await Promise.all([download(ask.url, torrent.host), asked]);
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

/** Whether Firefox lets the extension download from `host`, which the owner can take away. */
async function mayDownload(host: string): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins: [`https://${host}/*`] });
  } catch {
    return false;
  }
}

/**
 * The torrent, downloaded with the browser's cookies, as the script's
 * request does, a redirect followed: the link the site gives a signed-in
 * account downloads only with the sign-in. No word says its address, which
 * has the account's own key, but for who serves it.
 */
async function download(url: string, host: string): Promise<Uint8Array> {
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
        ? `${host} did not answer in time.`
        : `Could not reach ${host}.`,
    );
  }
  if (response.status !== 200)
    throw new Failure(`Torrent download failed (HTTP ${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // A torrent is a bencoded dictionary: it begins with "d".
  if (bytes[0] !== 0x64) throw new Failure("The downloaded file is not a torrent.");
  return bytes;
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
