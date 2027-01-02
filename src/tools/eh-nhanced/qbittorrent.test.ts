import { beforeEach, describe, expect, it, vi } from "vitest";
import { Failure } from "@/server/failure";
import { torrentFile, torrentOfFolder } from "../../test/e-hentai";
import { fakeQbittorrent } from "../../test/fake-qbittorrent";
import type { QbittorrentOptions } from "../../test/qbittorrent";
import { qbittorrentClient, TIMES } from "./qbittorrent";
import { QBITTORRENT_DEFAULTS } from "./settings";

/** A made-up API key, which nothing may say. */
const KEY = "a made up key";
const ADDRESS = "http://nas.example:8080";
const HASH = "1a".repeat(20);
const FILE = torrentFile("a made-up gallery.zip");

/** A stand-in qBittorrent that takes the key, and the client of it. */
function standIn(options: QbittorrentOptions = {}, downloadDir = "") {
  const qbittorrent = fakeQbittorrent(ADDRESS, { apiKey: KEY, ...options });
  const client = qbittorrentClient({ url: ADDRESS, apiKey: KEY, downloadDir });
  return { qbittorrent, client };
}

/** Add a torrent that is not there yet. */
async function added(client: ReturnType<typeof qbittorrentClient>, torrent = FILE) {
  const taken = await client.add(torrent, HASH);
  if ("there" in taken) throw new Error("It was there already.");
  return taken;
}

beforeEach(() => {
  vi.spyOn(TIMES, "look", "get").mockReturnValue(1);
});

describe("a torrent added to qBittorrent", () => {
  it("is put right into the download folder, signed in with the key", async () => {
    const { qbittorrent, client } = standIn({}, "/downloads/galleries");

    const taken = await added(client);

    expect(qbittorrent.added).toEqual([
      {
        contents: Buffer.from(FILE).toString("base64"),
        savepath: "/downloads/galleries",
        contentLayout: "Original",
      },
    ]);
    expect(await taken.ownName()).toBe("a made-up gallery.zip");
    expect(qbittorrent.arrived.map(({ authorization }) => authorization)).toEqual(
      qbittorrent.arrived.map(() => `Bearer ${KEY}`),
    );
  });

  it("goes where qBittorrent chooses, where no folder is set", async () => {
    const { qbittorrent, client } = standIn();

    await added(client);

    expect(qbittorrent.added[0]?.savepath).toBeNull();
  });

  it("has its file renamed, and is called so in the list", async () => {
    const { qbittorrent, client } = standIn();
    const taken = await added(client);

    await taken.rename("the title.zip");

    expect(qbittorrent.renamed).toEqual([
      { what: "renameFile", from: "a made-up gallery.zip", to: "the title.zip" },
      { what: "rename", from: HASH, to: "the title.zip" },
    ]);
  });

  it("has its folder renamed, where its files are in one", async () => {
    const { qbittorrent, client } = standIn();
    const taken = await added(
      client,
      torrentOfFolder("a made-up folder", ["1.jpg", "2.jpg"]),
    );
    expect(await taken.ownName()).toBe("a made-up folder");

    await taken.rename("the title");

    expect(qbittorrent.renamed[0]).toEqual({
      what: "renameFolder",
      from: "a made-up folder",
      to: "the title",
    });
    expect(await taken.ownName()).toBe("the title");
  });

  it("is waited for until qBittorrent has loaded it, and has renamed its file", async () => {
    const { qbittorrent, client } = standIn({ late: 3 });
    const taken = await added(client);

    await taken.rename("the title.zip");

    expect(await taken.ownName()).toBe("the title.zip");
    // The list's name is given once the file has its own.
    expect(qbittorrent.arrived.at(-2)?.asked).toBe("POST torrents/rename");
  });

  it("is given up where qBittorrent never lists it", async () => {
    vi.spyOn(TIMES, "done", "get").mockReturnValue(20);
    const { client } = standIn({ late: 1_000_000 });
    const taken = await added(client);

    await expect(taken.ownName()).rejects.toEqual(
      new Failure("qBittorrent did not list the torrent in time."),
    );
  });

  it("says why qBittorrent did not rename it, in its own words", async () => {
    const { client } = standIn({ renameFails: "The name is already in use" });
    const taken = await added(client);

    await expect(taken.rename("the title.zip")).rejects.toEqual(
      new Failure("The name is already in use"),
    );
  });

  it("says that a name is too long, which qBittorrent says of its characters", async () => {
    const { client } = standIn();
    const taken = await added(client);

    await expect(taken.rename(`${"長".repeat(85)}.zip`)).rejects.toEqual(
      new Failure("the name is longer than the 255 bytes a file's can have."),
    );
  });
});

describe("a torrent that qBittorrent does not take", () => {
  it("is there already, under the name its list has", async () => {
    const { client } = standIn();
    await (await added(client)).rename("the title.zip");

    expect(await client.add(FILE, HASH)).toEqual({ there: "the title.zip" });
  });

  it("is not said to be there where it is not, as while qBittorrent starts", async () => {
    const { client } = standIn({ starting: true });

    await expect(client.add(FILE, HASH)).rejects.toEqual(
      new Failure("qBittorrent did not take the torrent. Try again later."),
    );
  });
});

describe("qBittorrent's version", () => {
  it("is read from its answer", async () => {
    expect(await standIn().client.version()).toBe("5.3.2");
  });

  /** What is said where `answer` is all that answers at the address. */
  async function said(answer: () => Response, apiKey = KEY): Promise<unknown> {
    vi.stubGlobal("fetch", async () => answer());
    return qbittorrentClient({ ...QBITTORRENT_DEFAULTS, apiKey })
      .version()
      .catch((error: unknown) => error);
  }

  it.each([
    [
      "the key is not its own, or it is older than the keys",
      () => new Response("Forbidden", { status: 403 }),
      KEY,
      "qBittorrent refused the API key. It takes one from version 5.2 on.",
    ],
    [
      "there is no key, and it asks for one",
      () => new Response("Forbidden", { status: 403 }),
      "",
      "qBittorrent asks for its API key, which is in its options, under WebUI.",
    ],
    [
      "it does not take the address for its own",
      () => new Response("Unauthorized", { status: 401 }),
      KEY,
      "qBittorrent refused the request (HTTP 401). It has to be version 5.2 or newer, and the host header validation in its options, under WebUI, has to take this address.",
    ],
    [
      "another page answers there",
      () => new Response("<!doctype html><title>Something else</title>"),
      KEY,
      "What answers at this address is not qBittorrent.",
    ],
    [
      "it fails",
      () => new Response("", { status: 500 }),
      KEY,
      "qBittorrent responded with HTTP 500.",
    ],
  ])("is not read where %s, which is said", async (_, answer, key, words) => {
    expect(await said(answer, key)).toEqual(new Failure(words));
  });

  it("is not read without a key where qBittorrent asks nobody to sign in, as it would refuse the torrents", async () => {
    fakeQbittorrent(ADDRESS, { open: true });

    await expect(
      qbittorrentClient({ url: ADDRESS, apiKey: "", downloadDir: "" }).version(),
    ).rejects.toEqual(
      new Failure(
        "qBittorrent asks for its API key, which is in its options, under WebUI.",
      ),
    );
  });
});
