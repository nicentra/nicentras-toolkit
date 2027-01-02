// The applications a gallery's torrent can be sent to, of which the owner
// chooses one on the options page, and what the sending asks of whichever it
// is (`torrent.ts`). Each has a client of its own (`transmission.ts`,
// `qbittorrent.ts`), in the background script alone; the sites' pages know
// which one is chosen, by its name, and nothing of its settings.

/** What each is called, wherever a word says it. */
export const TORRENT_APPS = {
  transmission: "Transmission",
  qbittorrent: "qBittorrent",
} as const;

export type TorrentApp = keyof typeof TORRENT_APPS;

export const isTorrentApp = (value: unknown): value is TorrentApp =>
  typeof value === "string" && Object.hasOwn(TORRENT_APPS, value);

/**
 * The application a kept value names: Transmission where it names none, as it
 * was the only one until there was a choice.
 */
export const readTorrentApp = (value?: unknown): TorrentApp =>
  isTorrentApp(value) ? value : "transmission";

/** What an application did with a torrent it was given. */
export type Taken =
  /** It had the torrent before, under this name. */
  | { there: string }
  /** It added the torrent. */
  | {
      /** What the torrent is called there, which is its file's name or its folder's. */
      ownName: () => Promise<string>;
      /** Call it `name`, on the disk as well. */
      rename: (name: string) => Promise<void>;
    };

/** An application, as the owner set it up. What stood in the way is a `Failure`. */
export type TorrentClient = {
  /** Where it is, which takes Firefox's leave to reach. */
  url: string;
  /** Hand it a torrent, whose info hash is `hash`, for the folder of the settings. */
  add: (torrent: Uint8Array<ArrayBuffer>, hash: string) => Promise<Taken>;
  /** Its version, as the test of the connection says it. */
  version: () => Promise<string>;
};
