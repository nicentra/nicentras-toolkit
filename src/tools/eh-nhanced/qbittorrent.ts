// qBittorrent's Web API, in the background script: the key that the owner has
// it make signs in, as `Authorization: Bearer …`, and goes into that header
// and nowhere else.
//
// The key, and not the user name and the password, as qBittorrent refuses a
// request that another site's page may have had the browser make (its CSRF
// protection, on by default), also the sign-in itself. It tells one by the
// `Origin`, which Firefox sends with every POST of an extension
// (`moz-extension://…`, seen in Firefox 162) and lets nobody leave out. A
// request with the key is not held to that, which qBittorrent has from 5.2 on.
//
// Adding and renaming are answered before they are done: a torrent is there,
// and a file has its new name, a moment later, or some seconds where a disk
// has to start first. So each is looked for until it is so. What is said here
// of qBittorrent was read in the code of 5.3.2, and tried with it.
import { askServer, parsed } from "@/server/ask";
import { Failure } from "@/server/failure";
import type { Qbittorrent } from "./settings";
import type { TorrentClient } from "./torrent-apps";

/** How often a change is looked for, and for how long, in ms. */
export const TIMES = { look: 250, done: 30_000 };

/** The longest name a file can have, in bytes, where qBittorrent runs on Linux. */
const LONGEST_NAME = 255;

/** What qBittorrent at `settings` does with a torrent. */
export function qbittorrentClient(settings: Qbittorrent): TorrentClient {
  const { url, apiKey, downloadDir } = settings;

  /** One request of the Web API: a GET, or a POST of `form`. */
  async function ask(path: string, form?: FormData | URLSearchParams) {
    const answer = await askServer({
      name: "qBittorrent",
      url,
      path: `/api/v2/${path}`,
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      form,
    });
    // A key it does not know is no sign-in (403); what it answers 401 to, with
    // one, is an address whose host or port it does not take for its own.
    if (answer.status === 403 || (answer.status === 401 && !apiKey))
      throw new Failure(
        apiKey
          ? "qBittorrent refused the API key. It takes one from version 5.2 on."
          : "qBittorrent asks for its API key, which is in its options, under WebUI.",
      );
    if (answer.status === 401)
      throw new Failure(
        "qBittorrent refused the request (HTTP 401). It has to be version 5.2 or newer, and the host header validation in its options, under WebUI, has to take this address.",
      );
    return answer;
  }

  /** What `path` lists, as the objects in it; none where there is no such torrent (404). */
  async function list(path: string): Promise<Record<string, unknown>[]> {
    const { status, text } = await ask(path);
    if (status === 404) return [];
    const answer = status === 200 ? parsed(text) : null;
    if (!Array.isArray(answer)) throw wrong(status);
    return (answer as unknown[]).filter(
      (one): one is Record<string, unknown> => typeof one === "object" && one !== null,
    );
  }

  /** The paths of a torrent's files, below its download folder; none until it is there. */
  const pathsOf = async (hash: string) =>
    namesIn(await list(`torrents/files?${new URLSearchParams({ hash })}`));

  /** Have `name` given to a torrent, or to what is on the disk of it. */
  async function change(
    what: "rename" | "renameFile" | "renameFolder",
    name: string,
    fields: Record<string, string>,
  ): Promise<void> {
    const { status, text } = await ask(`torrents/${what}`, new URLSearchParams(fields));
    if (status >= 200 && status < 300) return;
    if (status !== 409) throw wrong(status);
    // Its own words say why not, but of a long name that it has characters it does not take.
    throw new Failure(
      new TextEncoder().encode(name).length > LONGEST_NAME
        ? `the name is longer than the ${LONGEST_NAME} bytes a file's can have.`
        : text,
    );
  }

  return {
    url,

    async add(torrent, hash) {
      const form = new FormData();
      form.set(
        "torrents",
        new File([torrent], `${hash}.torrent`, { type: "application/x-bittorrent" }),
      );
      if (downloadDir) form.set("savepath", downloadDir);
      // Right in that folder, whatever its options say of folders of their own.
      form.set("contentLayout", "Original");
      const { status, text } = await ask("torrents/add", form);
      if (status === 409) {
        // It is there already. It answers the same while it is starting.
        const [there] = namesIn(
          await list(`torrents/info?${new URLSearchParams({ hashes: hash })}`),
        );
        if (there !== undefined) return { there };
        throw new Failure("qBittorrent did not take the torrent. Try again later.");
      }
      if (status !== 200) throw wrong(status);
      const { added_torrent_ids: added } = (parsed(text) ?? {}) as {
        added_torrent_ids?: unknown;
      };
      const id = Array.isArray(added) ? (added as unknown[])[0] : undefined;
      if (typeof id !== "string")
        throw new Failure("qBittorrent did not report the added torrent.");

      const ownPath = async () =>
        rootOf(
          await lookFor(
            () => pathsOf(id),
            (paths) => paths.length > 0,
            "qBittorrent did not list the torrent in time.",
          ),
        );
      return {
        ownName: async () => (await ownPath()).name,
        rename: async (name) => {
          const { name: before, isFile } = await ownPath();
          await change(isFile ? "renameFile" : "renameFolder", name, {
            hash: id,
            oldPath: before,
            newPath: name,
          });
          await lookFor(
            () => pathsOf(id),
            (paths) => paths.length > 0 && rootOf(paths).name === name,
            "qBittorrent did not rename the file in time.",
          );
          // And what its list calls the torrent, which is a name of its own.
          await change("rename", name, { hash: id, name });
        },
      };
    },

    async version() {
      // A POST, as the sending is: one that asks nobody at home to sign in
      // answers a GET without a key, and refuses every POST.
      const { status, text } = await ask("app/version", new URLSearchParams());
      if (status !== 200) throw wrong(status);
      const [, version] = /^v?(\d+(?:\.\d+)+\S*)$/.exec(text.trim()) ?? [];
      if (!version)
        throw new Failure("What answers at this address is not qBittorrent.");
      return version;
    },
  };
}

/** What is said of an answer that is none of those the Web API gives. */
const wrong = (status: number) =>
  new Failure(
    status === 200
      ? "What answers at this address is not qBittorrent."
      : `qBittorrent responded with HTTP ${status}.`,
  );

/** The names of what it lists. */
const namesIn = (listed: readonly Record<string, unknown>[]): string[] =>
  listed.map(({ name }) => name).filter((name) => typeof name === "string");

/**
 * What a torrent is on the disk, by its files' paths: its one file, or the
 * folder that all of its files are in.
 */
function rootOf(paths: readonly string[]): { name: string; isFile: boolean } {
  const [name = "", ...below] = (paths[0] ?? "").split("/");
  return { name, isFile: !below.length };
}

/** Look with `look` until what it gives is `right`, and give that; `late` is said where it never is. */
async function lookFor<T>(
  look: () => Promise<T>,
  right: (found: T) => boolean,
  late: string,
): Promise<T> {
  const until = Date.now() + TIMES.done;
  for (;;) {
    const found = await look();
    if (right(found)) return found;
    if (Date.now() >= until) throw new Failure(late);
    await new Promise((resolve) => setTimeout(resolve, TIMES.look));
  }
}
