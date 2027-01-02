// A gallery's torrent sent to the application the owner chose, Transmission
// or qBittorrent, as the user script sends it to Transmission
// (`sendTorrentToTransmission`), in the background script, which may do what
// the site's page may not: download from the tracker with the browser's
// cookies, ask the site's API, and reach the application on `http://`. What
// differs between the two is their clients' (`torrent-apps.ts`).
//
// The page asks, with the torrent's address, the gallery and the page's
// heading; it hears each step and how it ended, in words, and nothing of the
// settings. What it sends is read from the site's page, which a script of the
// page can change: the listener takes only an address of the form the sites'
// torrents have (`isTorrentAddress`), and only a torrent of the gallery the
// page names is downloaded, which the site's API tells (`sendTorrent`).
import { browser } from "wxt/browser";
import { keptAwake } from "@/background/awake";
import { mayReach } from "@/server/address";
import { Failure, wordsOf } from "@/server/failure";
import { askGallery } from "./gdata";
import { qbittorrentClient } from "./qbittorrent";
import { noteSent, SENT } from "./sent";
import * as settings from "./settings";
import { TORRENT_APPS, type TorrentApp, type TorrentClient } from "./torrent-apps";
import { transmissionClient } from "./transmission";

/** The cookie store of the tabs in no container and no private window. */
export const DEFAULT_STORE = "firefox-default";

/** The most that is taken of the page's heading: far more than a gallery's title. */
export const MOST_HEADING = 1_000;

/** How long the download may take, in ms, as the script's requests. */
const REQUEST_TIME = 30_000;

/** Each application's client, as the owner set it up. */
const CLIENTS: Record<TorrentApp, () => Promise<TorrentClient>> = {
  transmission: async () => transmissionClient(await settings.getTransmission()),
  qbittorrent: async () => qbittorrentClient(await settings.getQbittorrent()),
};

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
 * Send the torrent at `ask.url` to the application chosen, saying each step,
 * and give what came of it in words; a `Failure` says what stood in the way. The
 * torrent is downloaded with the cookies of the tabs outside containers,
 * where the owner is signed in to the site: a tab of another store (a
 * container, a private window) asks for nothing to be sent.
 *
 * Only a torrent of the gallery that `ask` names is downloaded: one whose
 * address has the gallery's number, or whose hash the site's API lists for
 * the gallery. Where the API does not answer, the number alone decides.
 *
 * Once the application has the torrent, the gallery is written down as sent,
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
  const app = await settings.get("torrentApp");
  const appName = TORRENT_APPS[app];
  const client = await CLIENTS[app]();
  if (!(await mayReach(client.url)))
    throw new Failure(
      `Not sent: the extension may not reach ${appName}'s address yet. Allow it in EH nHanced's settings, under "Sending torrents".`,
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

  step(`Adding to ${appName}…`);
  const taken = await client.add(bytes, torrent.hash);
  await remember(ask.gid);
  if ("there" in taken) return `Already in ${appName} as "${taken.there}".`;

  let own = "";
  try {
    own = await taken.ownName();
    const name = torrentTargetName(title, ask.gid, ask.token, own);
    if (own === name) return `Added as "${name}".`;
    step("Renaming…");
    await taken.rename(name);
    return `Added as "${name}".`;
  } catch (error) {
    return `Added${own && ` as "${own}"`}, but renaming failed: ${wordsOf(error)}`;
  }
}

/**
 * Write down that the gallery was sent, and make room where there are too
 * many, which nothing waits for. The torrent is in the application either way:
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
 * Ask an application for its version, as the script's "Test connection" does
 * with Transmission, and say what it answered, or what stood in the way.
 */
export async function testTorrentApp(
  app: TorrentApp,
): Promise<{ connected: boolean; words: string }> {
  const client = await CLIENTS[app]();
  if (!(await mayReach(client.url)))
    return {
      connected: false,
      words: "The extension may not reach that address yet: allow it first.",
    };
  try {
    const version = await client.version();
    return {
      connected: true,
      words: `Connected to ${TORRENT_APPS[app]} ${version}.`,
    };
  } catch (error) {
    return { connected: false, words: wordsOf(error) };
  }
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
async function download(url: string, host: string): Promise<Uint8Array<ArrayBuffer>> {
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
 * full-width form instead (`/` is the applications' separator of folders too).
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
 * The name a torrent is given where it was sent: the gallery's title, its id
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
