// A stand-in qBittorrent's Web API, as the unit tests' fake in place of
// `fetch` (`fakeQbittorrent` of `fake-qbittorrent.ts`) and the browser tests'
// server (`standInQbittorrent` of `tests/e2e/stand-ins.ts`) answer. It answers
// as qBittorrent 5.3.2 was seen to (2027-01-02): a request without its key is
// refused, as one of another site's page where it is a POST; a torrent is
// added once, listed, and its file or folder renamed, a while after the answer
// where it takes its time; and it writes down what arrived. It needs no test
// runner: the browser tests' server and `pnpm run shots` run it in Node as it is.

/** What it is started with. */
export type QbittorrentOptions = {
  /** What it says its version is. */
  version?: string;
  /** The API key it takes; none is an older one's, which knows of no keys. */
  apiKey?: string | null;
  /** Whether it asks nobody to sign in, as its options can say of addresses at home. */
  open?: boolean;
  /** Why it fails to rename a file or a folder, where it does. */
  renameFails?: string;
  /** How long it takes to answer `torrents/add`, in ms. */
  addAfter?: number;
  /** How often a torrent's files are asked for before they are there, or have their new name. */
  late?: number;
  /** Whether it takes no torrent, as while it is starting. */
  starting?: boolean;
};

/** What it is asked: the path below `/api/v2/`, and the fields of a form. */
export type QbittorrentAsk = {
  method: string;
  path: string;
  query: URLSearchParams;
  header: (name: string) => string | null;
  form: Pick<FormData, "get"> | null;
};

/** A torrent as it was added. */
export type QbittorrentAdded = {
  /** The file's contents, in base64. */
  contents: string;
  /** The download folder asked for. */
  savepath: string | null;
  contentLayout: string | null;
};

export type QbittorrentStandIn = {
  /** Every request, in the order it came. */
  arrived: { asked: string; authorization: string | null }[];
  added: QbittorrentAdded[];
  /** What was renamed: a file, a folder, or a torrent in the list (`from` is its hash). */
  renamed: { what: string; from: string; to: string }[];
  /** The answer to a request: its status, its type and its body. */
  answer(ask: QbittorrentAsk): Promise<{ status: number; type: string; body: string }>;
};

/** A torrent it has: what the list calls it, its files, and the changes not done yet. */
type Torrent = { name: string; files: string[]; waits: number; change: () => void };

/** The strings that stand in `text`, bencoded, right after `before`. */
function stringsAfter(text: string, before: string): string[] {
  return text.split(before).flatMap((rest, at) => {
    const length = at ? /^(\d+):/.exec(rest) : null;
    if (!length) return [];
    const bytes = new TextEncoder().encode(rest.slice(length[0].length));
    return [new TextDecoder().decode(bytes.slice(0, Number(length[1])))];
  });
}

/** A torrent's name and its files' paths: its one file, or those in its folder. */
function read(contents: string): { name: string; files: string[] } {
  const [name = "unnamed"] = stringsAfter(contents, "4:name");
  const inFolder = stringsAfter(contents, "4:pathl");
  return {
    name,
    files: inFolder.length ? inFolder.map((of) => `${name}/${of}`) : [name],
  };
}

/** A stand-in qBittorrent with `options`. */
export function standInQbittorrent(
  options: QbittorrentOptions = {},
): QbittorrentStandIn {
  const {
    version = "5.3.2",
    apiKey = null,
    open = false,
    renameFails,
    addAfter = 0,
    late = 0,
    starting = false,
  } = options;
  const arrived: QbittorrentStandIn["arrived"] = [];
  const added: QbittorrentAdded[] = [];
  const renamed: QbittorrentStandIn["renamed"] = [];
  const torrents = new Map<string, Torrent>();

  const text = (status: number, body: string) => ({ status, type: "text/plain", body });
  const json = (value: unknown) => ({
    status: 200,
    type: "application/json",
    body: JSON.stringify(value),
  });
  const notFound = text(404, "Not Found");

  /** Have `change` done to a torrent once its files were asked for `late` times in vain. */
  function soon(torrent: Torrent, change: () => void) {
    torrent.waits = late;
    torrent.change = change;
    if (!late) change();
  }

  async function add(form: QbittorrentAsk["form"]) {
    const file = form?.get("torrents");
    if (!file || typeof file === "string") return text(400, "Bad Request");
    await new Promise((resolve) => setTimeout(resolve, addAfter));
    const contents = new Uint8Array(await file.arrayBuffer());
    added.push({
      contents: btoa(String.fromCharCode(...contents)),
      savepath: form?.get("savepath") as string | null,
      contentLayout: form?.get("contentLayout") as string | null,
    });
    // The made-up torrents have made-up hashes, which qBittorrent works out of
    // their contents: here it goes by the file's name.
    const hash = file.name.replace(/\.torrent$/, "");
    if (starting || torrents.has(hash)) return text(409, "Conflict");
    const { name, files } = read(new TextDecoder().decode(contents));
    const torrent: Torrent = { name, files: [], waits: 0, change: () => undefined };
    torrents.set(hash, torrent);
    soon(torrent, () => {
      torrent.files = files;
    });
    return json({
      added_torrent_ids: [hash],
      failure_count: 0,
      pending_count: 0,
      success_count: 1,
    });
  }

  function rename(what: string, form: QbittorrentAsk["form"]) {
    const value = (name: string) => {
      const given = form?.get(name);
      return typeof given === "string" ? given : "";
    };
    const hash = value("hash");
    const torrent = torrents.get(hash);
    if (!torrent) return notFound;
    if (what === "rename") {
      torrent.name = value("name");
      renamed.push({ what, from: hash, to: torrent.name });
      return text(200, "");
    }
    if (renameFails) return text(409, renameFails);
    const from = value("oldPath");
    const to = value("newPath");
    const isIt = (path: string) =>
      what === "renameFile" ? path === from : path.startsWith(`${from}/`);
    if (!torrent.files.some(isIt)) return text(409, `No such file: '${from}'.`);
    if (to.split("/").some((part) => new TextEncoder().encode(part).length > 255))
      return text(409, "File name has invalid characters");
    renamed.push({ what, from, to });
    soon(torrent, () => {
      torrent.files = torrent.files.map((path) =>
        isIt(path) ? to + path.slice(from.length) : path,
      );
    });
    return text(200, "");
  }

  function filesOf(hash: string) {
    const torrent = torrents.get(hash);
    if (!torrent) return notFound;
    const answer = torrent.files.length
      ? json(torrent.files.map((name, index) => ({ index, name, progress: 0 })))
      : notFound;
    if (torrent.waits && !--torrent.waits) torrent.change();
    return answer;
  }

  return {
    arrived,
    added,
    renamed,
    async answer({ method, path, query, header, form }) {
      const authorization = header("Authorization");
      arrived.push({ asked: `${method} ${path}`, authorization });
      if (!apiKey || authorization !== `Bearer ${apiKey}`) {
        // Another site's page may have had the browser make the request (its
        // CSRF protection), but for one with a key, where it knows of keys.
        const isForeign = header("Origin") !== null && !(apiKey && authorization);
        if (isForeign) return text(401, "Unauthorized");
        if (!open || authorization) return text(403, "Forbidden");
      }
      if (path === "app/version") return text(200, `v${version}`);
      if (path === "torrents/add") return add(form);
      if (path === "torrents/files") return filesOf(query.get("hash") ?? "");
      if (path === "torrents/info") {
        const hash = query.get("hashes") ?? "";
        const torrent = torrents.get(hash);
        return json(torrent ? [{ hash, name: torrent.name }] : []);
      }
      if (/^torrents\/rename(File|Folder)?$/.test(path))
        return rename(path.replace("torrents/", ""), form);
      return notFound;
    },
  };
}
