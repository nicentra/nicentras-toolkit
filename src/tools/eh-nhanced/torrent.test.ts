import { beforeEach, describe, expect, it, vi } from "vitest";
import { Failure } from "@/server/failure";
import { promised } from "../../test/browser";
import {
  ACCOUNT,
  addressOf,
  API_TITLES,
  DECODED_TITLE_JPN,
  type EHentaiHost,
  GALLERY,
  gdataAnswer,
  hrefOf,
  TORRENTS,
  torrentFile,
  UPDATED,
} from "../../test/e-hentai";
import { fakeQbittorrent } from "../../test/fake-qbittorrent";
import { fakeTransmission } from "../../test/fake-transmission";
import type { QbittorrentOptions } from "../../test/qbittorrent";
import type { TransmissionOptions } from "../../test/transmission";
import { askGallery, decodeEntities } from "./gdata";
import { noteSent, SENT } from "./sent";
import * as settings from "./settings";
import {
  isTorrentAddress,
  sanitizeFileName,
  sendTorrent,
  type TorrentAsk,
  testTorrentApp,
  torrentTargetName,
} from "./torrent";

const [TORRENT] = TORRENTS;
const ADDRESS = addressOf(TORRENT);
const GID = String(GALLERY.gid);
const ASK = { url: ADDRESS, gid: GID, token: GALLERY.token, heading: GALLERY.title };
const PASSWORD = "a made up password";
const HOSTS: EHentaiHost[] = ["e-hentai.org", "exhentai.org"];

/** The name the torrent is given: the Japanese title, the gallery, and the torrent's extension. */
const TARGET = `[スタンドイン・サークル (架空の作家)] テストの画廊： ＂第1／2部＂ & その他？ ★' [GID ${GID} GT ${GALLERY.token}].zip`;

/** Transmission at an address of its own for each test, whose session is not known yet. */
let port = 19_000;

type Site = {
  /** What the tracker answers, where it is not the torrent. */
  tracker?: () => Response | Promise<Response>;
  /** What the API answers, where it is not the gallery's metadata. */
  api?: () => Response | Promise<Response>;
};

/**
 * A stand-in Transmission, with the site's tracker and API beside it, in
 * place of `fetch`; Transmission's settings kept as `changes` say.
 */
async function standIns(
  options: TransmissionOptions = {},
  site: Site = {},
  changes: Partial<settings.Transmission> = {},
) {
  const url = `http://localhost:${++port}/transmission/rpc`;
  await settings.setTransmission({ url, ...changes });
  return fakeTransmission(url, options, siteOf(site));
}

/** What the site's tracker and its API answer, in place of `fetch`. */
function siteOf(site: Site) {
  return async (address: string, init: RequestInit) => {
    const torrent = [...TORRENTS, ...UPDATED.torrents].find((one) =>
      HOSTS.some((host) => addressOf(one, host) === address),
    );
    if (torrent) return site.tracker?.() ?? new Response(torrentFile(torrent.name));
    if (address === "https://api.e-hentai.org/api.php") {
      if (site.api) return site.api();
      const { gidlist } = JSON.parse(init.body as string) as {
        gidlist: [number, string][];
      };
      const [[gid, token] = [0, ""]] = gidlist;
      return new Response(gdataAnswer(gid, token));
    }
    throw new TypeError("NetworkError when attempting to fetch resource.");
  };
}

/** A made-up API key of qBittorrent's, which nothing may say. */
const KEY = "a made up key";

/**
 * A stand-in qBittorrent, which the owner chose, with the site's tracker and
 * API beside it, in place of `fetch`; its settings kept as `changes` say.
 */
async function withQbittorrent(
  options: QbittorrentOptions = {},
  changes: Partial<settings.Qbittorrent> = {},
) {
  const url = `http://localhost:${++port}`;
  await settings.set("torrentApp", "qbittorrent");
  await settings.setQbittorrent({ url, apiKey: KEY, ...changes });
  return fakeQbittorrent(url, { apiKey: KEY, ...options }, siteOf({}));
}

/** Firefox's leave: everything at install, and no other host. */
function leave({ tracker = true, exhentai = true, transmission = true } = {}) {
  vi.spyOn(promised.permissions, "contains").mockImplementation(async ({ origins }) =>
    (origins ?? []).every((origin) =>
      origin === "https://ehtracker.org/*"
        ? tracker
        : origin === "https://exhentai.org/*"
          ? exhentai
          : origin === "http://localhost/*"
            ? transmission
            : false,
    ),
  );
}

/** Send the torrent as the page asks it, from a tab of `store` (outside containers); and the steps said. */
async function send(
  ask: TorrentAsk = ASK,
  { store = "firefox-default" }: { store?: string | null } = {},
) {
  const steps: string[] = [];
  const said = await sendTorrent(ask, {
    store: store ?? undefined,
    step: (words) => steps.push(words),
  }).catch((error: unknown) => error);
  return { said, steps };
}

beforeEach(() => {
  leave();
});

describe("a torrent sent to Transmission", () => {
  it.each([
    ["E-Hentai", "e-hentai.org", "https://ehtracker.org/get/"],
    ["ExHentai", "exhentai.org", "https://exhentai.org/torrent/"],
  ] as const)(
    "is downloaded from where %s serves it, as its link has it for a signed-in account",
    async (_, host, from) => {
      const transmission = await standIns();

      const { said } = await send({ ...ASK, url: addressOf(TORRENT, host) });

      expect(said).toBe(`Added as "${TARGET}".`);
      const [download] = transmission.requests.filter(({ address }) =>
        address.endsWith(".torrent"),
      );
      expect(download?.address).toBe(
        `${from}${GID}/${TORRENT.key}/${ACCOUNT}/${TORRENT.hash}.torrent`,
      );
      expect(download?.init).toMatchObject({ credentials: "include" });
    },
  );

  it("is downloaded with the browser's cookies, added into the download folder, and renamed to the gallery's title", async () => {
    const transmission = await standIns(
      {},
      {},
      { downloadDir: "/downloads/galleries" },
    );

    const { said, steps } = await send();

    expect(said).toBe(`Added as "${TARGET}".`);
    expect(steps).toEqual([
      "Downloading torrent…",
      "Adding to Transmission…",
      "Renaming…",
    ]);
    const download = transmission.requests.find(
      (request) => request.address === ADDRESS,
    );
    expect(download?.init).toMatchObject({
      credentials: "include",
      redirect: "follow",
    });
    expect(transmission.added).toEqual([
      {
        metainfo: Buffer.from(torrentFile(TORRENT.name)).toString("base64"),
        downloadDir: "/downloads/galleries",
      },
    ]);
    expect(transmission.renamed).toEqual([
      { ids: [1], path: TORRENT.name, name: TARGET },
    ]);
  });

  it("is added where Transmission chooses, where no download folder is set", async () => {
    const transmission = await standIns();

    await send();

    expect(transmission.added[0]?.downloadDir).toBeNull();
  });

  it("is added and renamed in the old protocol, by an older Transmission", async () => {
    const transmission = await standIns({ rpcVersion: "5.4.0" });

    const { said } = await send();

    expect(said).toBe(`Added as "${TARGET}".`);
    expect(transmission.renamed).toEqual([
      { ids: [1], path: TORRENT.name, name: TARGET },
    ]);
  });

  it("signs in to Transmission, and says nothing of its settings", async () => {
    const transmission = await standIns(
      { username: "owner", password: PASSWORD },
      {},
      { username: "owner", password: PASSWORD },
    );

    const { said, steps } = await send();

    expect(transmission.arrived.every((arrival) => arrival.authorization)).toBe(true);
    expect(JSON.stringify([said, steps])).not.toContain(PASSWORD);
    expect(JSON.stringify([said, steps])).not.toContain("localhost");
  });

  it("is said to be there already, where Transmission has it", async () => {
    const transmission = await standIns();
    await send();

    const { said, steps } = await send();

    expect(said).toBe(`Already in Transmission as "${TORRENT.name}".`);
    expect(steps).toEqual(["Downloading torrent…", "Adding to Transmission…"]);
    expect(transmission.renamed).toHaveLength(1);
  });

  it("is written down as sent once Transmission has it, and again where it had it before", async () => {
    await standIns();
    await send();
    const first = (await SENT.get([GID])).get(GID);
    expect(first?.at).toBeGreaterThan(Date.now() - 10_000);
    await noteSent(GID, 1_000);

    const { said } = await send();

    expect(said).toMatch(/^Already in Transmission/);
    expect((await SENT.get([GID])).get(GID)?.at).toBeGreaterThan(1_000);
  });

  it("is not written down as sent where Transmission did not take it", async () => {
    await standIns(
      { username: "owner", password: PASSWORD },
      {},
      { username: "owner", password: "not the password" },
    );

    await send();

    expect(await SENT.count()).toBe(0);
  });

  it("is sent all the same where that cannot be written down", async () => {
    await standIns();
    vi.spyOn(SENT, "set").mockRejectedValue(new Error("the storage is full"));

    expect((await send()).said).toBe(`Added as "${TARGET}".`);
  });

  it("is said to be added under its own name, where renaming it failed", async () => {
    await standIns({ renameFails: "Invalid argument" });

    const { said } = await send();

    expect(said).toBe(
      `Added as "${TORRENT.name}", but renaming failed: Invalid argument`,
    );
  });

  it("is named after the page's heading, where the API gives no title", async () => {
    const transmission = await standIns(
      {},
      { api: () => new Response("", { status: 503 }) },
    );

    await send();

    expect(transmission.renamed[0]?.name).toBe(
      `[Stand-in Circle (Made-up Artist)] A Gallery of the Tests [English] [GID ${GID} GT ${GALLERY.token}].zip`,
    );
  });

  it("is named after the page's heading, where the API gives an empty title", async () => {
    const transmission = await standIns(
      {},
      { api: () => Response.json({ gmetadata: [{ title: "  ", title_jpn: "" }] }) },
    );

    await send({ ...ASK, heading: "  the heading  " });

    expect(transmission.renamed[0]?.name).toMatch(/^the heading \[GID /);
  });

  it("is not added where the tracker gives a page that is no torrent", async () => {
    const transmission = await standIns(
      {},
      { tracker: () => new Response("<html>Please log in.</html>") },
    );

    const { said } = await send();

    expect(said).toEqual(new Failure("The downloaded file is not a torrent."));
    expect(transmission.added).toEqual([]);
  });

  it("is not added where the tracker refuses it", async () => {
    await standIns({}, { tracker: () => new Response("", { status: 404 }) });

    const { said } = await send();

    expect(said).toEqual(new Failure("Torrent download failed (HTTP 404)."));
  });

  it.each([
    ["Could not reach ehtracker.org.", () => new TypeError("NetworkError")],
    [
      "ehtracker.org did not answer in time.",
      () => new DOMException("The operation timed out.", "TimeoutError"),
    ],
  ])(
    "says nothing of its address, which has the account's key: %s",
    async (words, error) => {
      await standIns({}, { tracker: () => Promise.reject(error()) });

      const { said, steps } = await send();

      expect(said).toEqual(new Failure(words));
      expect(String(said) + steps.join()).not.toContain(TORRENT.key);
      expect(String(said) + steps.join()).not.toContain(ACCOUNT);
    },
  );

  it("says that it was ExHentai that could not be reached, where it serves the torrent", async () => {
    await standIns(
      {},
      { tracker: () => Promise.reject(new TypeError("NetworkError")) },
    );

    const { said } = await send({ ...ASK, url: addressOf(TORRENT, "exhentai.org") });

    expect(said).toEqual(new Failure("Could not reach exhentai.org."));
  });

  it("says Transmission's error where it fails", async () => {
    await standIns({}, {}, {});
    vi.stubGlobal("fetch", async (address: string) =>
      address === ADDRESS
        ? new Response(torrentFile(TORRENT.name))
        : new Response("", { status: 401 }),
    );

    const { said } = await send();

    expect(said).toEqual(
      new Failure("Transmission rejected the username or password."),
    );
  });

  it("asks the site's API once, for its title and whose it is", async () => {
    const transmission = await standIns();

    await send();

    expect(
      transmission.requests.filter(({ address }) => address.includes("api.e-hentai")),
    ).toHaveLength(1);
  });

  it("is not sent from a tab in a container, or in a private window", async () => {
    const transmission = await standIns();

    // A tab Firefox says no store of is none outside containers either.
    for (const store of ["firefox-container-1", "firefox-private", null]) {
      const { said, steps } = await send(ASK, { store });
      expect(said).toEqual(
        new Failure(
          "Not sent: the extension downloads a torrent with the cookies of the tabs outside containers and private windows. Send it from such a tab.",
        ),
      );
      expect(steps).toEqual([]);
    }
    expect(transmission.requests).toEqual([]);
  });

  it("is not sent where the extension may not reach Transmission's address", async () => {
    const transmission = await standIns({}, {}, { url: "http://nas.local:9091/rpc" });

    const { said } = await send();

    expect(said).toEqual(
      new Failure(
        "Not sent: the extension may not reach Transmission's address yet. Allow it in EH nHanced's settings, under \"Sending torrents\".",
      ),
    );
    expect(transmission.requests).toEqual([]);
  });

  it.each([
    ["e-hentai.org", "ehtracker.org", { tracker: false }],
    ["exhentai.org", "exhentai.org", { exhentai: false }],
  ] as const)(
    "is not sent where Firefox does not let the extension download from who serves it on %s",
    async (host, serves, taken) => {
      leave(taken);
      const transmission = await standIns();

      const { said } = await send({ ...ASK, url: addressOf(TORRENT, host) });

      expect(said).toEqual(
        new Failure(
          `Not sent: Firefox does not let the extension download from ${serves}. Allow it in EH nHanced's settings.`,
        ),
      );
      expect(transmission.requests).toEqual([]);
    },
  );

  it("asks for no leave but that of who serves it", async () => {
    leave({ tracker: false });
    await standIns();

    const { said } = await send({ ...ASK, url: addressOf(TORRENT, "exhentai.org") });

    expect(said).toBe(`Added as "${TARGET}".`);
  });
});

describe("a torrent sent to qBittorrent", () => {
  it("is added into the download folder and renamed to the gallery's title, each step said", async () => {
    const qbittorrent = await withQbittorrent(
      {},
      { downloadDir: "/downloads/galleries" },
    );

    const { said, steps } = await send();

    expect(said).toBe(`Added as "${TARGET}".`);
    expect(steps).toEqual([
      "Downloading torrent…",
      "Adding to qBittorrent…",
      "Renaming…",
    ]);
    expect(qbittorrent.added).toEqual([
      {
        contents: Buffer.from(torrentFile(TORRENT.name)).toString("base64"),
        savepath: "/downloads/galleries",
        contentLayout: "Original",
      },
    ]);
    expect(qbittorrent.renamed).toEqual([
      { what: "renameFile", from: TORRENT.name, to: TARGET },
      { what: "rename", from: TORRENT.hash, to: TARGET },
    ]);
  });

  it("leaves Transmission alone, whose settings stay, and the other way round", async () => {
    const qbittorrent = await withQbittorrent();
    await settings.setTransmission({ username: "owner", password: PASSWORD });
    await send();
    expect(qbittorrent.added).toHaveLength(1);
    await settings.set("torrentApp", "transmission");

    const transmission = await standIns({ username: "owner", password: PASSWORD });

    expect((await send()).said).toBe(`Added as "${TARGET}".`);
    expect(transmission.added).toHaveLength(1);
    expect(qbittorrent.added).toHaveLength(1);
  });

  it("says nothing of its settings", async () => {
    const qbittorrent = await withQbittorrent();

    const { said, steps } = await send();

    expect(qbittorrent.arrived.every(({ authorization }) => authorization)).toBe(true);
    expect(JSON.stringify([said, steps])).not.toContain(KEY);
    expect(JSON.stringify([said, steps])).not.toContain("localhost");
  });

  it("has the key in no request but qBittorrent's", async () => {
    const { requests } = await withQbittorrent();

    await send();

    const others = requests.filter(({ address }) => !address.includes("localhost"));
    expect(others).toHaveLength(2);
    expect(JSON.stringify(others)).not.toContain(KEY);
  });

  it("is said to be there already, where qBittorrent has it, and written down as sent", async () => {
    const qbittorrent = await withQbittorrent();
    await send();
    await noteSent(GID, 1_000);

    const { said, steps } = await send();

    expect(said).toBe(`Already in qBittorrent as "${TARGET}".`);
    expect(steps).toEqual(["Downloading torrent…", "Adding to qBittorrent…"]);
    expect(qbittorrent.renamed).toHaveLength(2);
    expect((await SENT.get([GID])).get(GID)?.at).toBeGreaterThan(1_000);
  });

  it("is said to be added under its own name, where renaming it failed", async () => {
    await withQbittorrent({ renameFails: "The name is already in use" });

    expect((await send()).said).toBe(
      `Added as "${TORRENT.name}", but renaming failed: The name is already in use`,
    );
    expect(await SENT.count()).toBe(1);
  });

  it.each([
    [
      "does not know the key",
      { apiKey: "another made up key" },
      "qBittorrent refused the API key. It takes one from version 5.2 on.",
    ],
    [
      "is too old to know of keys",
      { apiKey: null },
      "qBittorrent refused the request (HTTP 401). It has to be version 5.2 or newer, and the host header validation in its options, under WebUI, has to take this address.",
    ],
  ])(
    "is not written down as sent where qBittorrent %s, which is said",
    async (_, options, words) => {
      const qbittorrent = await withQbittorrent(options);

      const { said } = await send();

      expect(said).toEqual(new Failure(words));
      // Not tried again by itself.
      expect(qbittorrent.arrived).toHaveLength(1);
      expect(await SENT.count()).toBe(0);
    },
  );

  it("is not sent where the extension may not reach qBittorrent's address", async () => {
    const qbittorrent = await withQbittorrent({}, { url: "http://nas.local:8080" });

    const { said } = await send();

    expect(said).toEqual(
      new Failure(
        "Not sent: the extension may not reach qBittorrent's address yet. Allow it in EH nHanced's settings, under \"Sending torrents\".",
      ),
    );
    expect(qbittorrent.requests).toEqual([]);
  });
});

describe("a torrent whose address has another gallery's number", () => {
  const ASK_UPDATED = {
    gid: String(UPDATED.gid),
    token: UPDATED.token,
    heading: UPDATED.title,
  };
  const downloads = (transmission: Awaited<ReturnType<typeof standIns>>) =>
    transmission.requests.filter(({ address }) => address.includes("ehtracker.org"));

  it.each(UPDATED.torrents)(
    "is sent where the API lists its hash for the gallery: $name",
    async (torrent) => {
      const transmission = await standIns();

      const { said, steps } = await send({ ...ASK_UPDATED, url: addressOf(torrent) });

      expect(said).toBe(
        `Added as "[Paper Crane] Landscapes Vol. 3 [GID ${UPDATED.gid} GT ${UPDATED.token}].zip".`,
      );
      expect(steps[0]).toBe("Checking whose torrent it is…");
      expect(transmission.added).toHaveLength(1);
      // Asked once, for this and for the title.
      expect(
        transmission.requests.filter(({ address }) => address.includes("api.e-hentai")),
      ).toHaveLength(1);
    },
  );

  it("is not sent, nor downloaded, where the API does not list it", async () => {
    const transmission = await standIns();

    const { said } = await send({ ...ASK_UPDATED, url: ADDRESS });

    expect(said).toEqual(
      new Failure(
        "Not sent: this is a torrent of another gallery. The site's API does not list it for this one.",
      ),
    );
    expect(downloads(transmission)).toEqual([]);
    expect(transmission.added).toEqual([]);
  });

  it.each([
    ["does not answer", () => Promise.reject(new TypeError("NetworkError"))],
    ["answers a failure", () => new Response("", { status: 503 })],
    ["answers an error", () => new Response(gdataAnswer(UPDATED.gid, "ffffffffff"))],
  ])("is not sent, nor downloaded, where the API %s", async (_, api) => {
    const transmission = await standIns({}, { api });

    const { said } = await send({
      ...ASK_UPDATED,
      url: addressOf(UPDATED.torrents[0]),
    });

    expect(said).toEqual(
      new Failure(
        "Not sent: the torrent's address names another gallery, and the site's API did not say whether the torrent is this one's too. Try again later.",
      ),
    );
    expect(downloads(transmission)).toEqual([]);
  });
});

describe("the test of the connection", () => {
  it("says Transmission's version and its protocol", async () => {
    await standIns();

    expect(await testTorrentApp("transmission")).toEqual({
      connected: true,
      words: "Connected to Transmission 4.1.0 (stand-in) (JSON-RPC).",
    });
  });

  it("says the old protocol of an older Transmission", async () => {
    await standIns({ rpcVersion: "5.4.0", version: "4.0.6 (stand-in)" });

    expect(await testTorrentApp("transmission")).toEqual({
      connected: true,
      words: "Connected to Transmission 4.0.6 (stand-in) (legacy RPC).",
    });
  });

  it("says what stood in the way", async () => {
    await standIns({ username: "owner", password: PASSWORD });

    expect(await testTorrentApp("transmission")).toEqual({
      connected: false,
      words: "Transmission rejected the username or password.",
    });
  });

  it("is of the application asked about, whichever is chosen", async () => {
    await withQbittorrent();
    await settings.set("torrentApp", "transmission");

    expect(await testTorrentApp("qbittorrent")).toEqual({
      connected: true,
      words: "Connected to qBittorrent 5.3.2.",
    });
  });

  it("asks nothing where the extension may not reach the address", async () => {
    const transmission = await standIns({}, {}, { url: "http://nas.local:9091/rpc" });

    expect(await testTorrentApp("transmission")).toEqual({
      connected: false,
      words: "The extension may not reach that address yet: allow it first.",
    });
    expect(transmission.requests).toEqual([]);
  });
});

describe("a gallery, as the site's API says it", () => {
  it("has its Japanese title, its references decoded, and its torrents' hashes, asked without the browser's cookies", async () => {
    const transmission = await standIns();

    expect(await askGallery(GID, GALLERY.token)).toEqual({
      title: DECODED_TITLE_JPN,
      hashes: TORRENTS.map(({ hash }) => hash),
    });
    const [asked] = transmission.requests;
    expect(asked?.init).toMatchObject({ method: "POST", credentials: "omit" });
    expect(JSON.parse(asked?.init.body as string)).toEqual({
      method: "gdata",
      gidlist: [[GALLERY.gid, GALLERY.token]],
      namespace: 1,
    });
  });

  it("has the romanized title where the gallery has no Japanese one", async () => {
    await standIns(
      {},
      {
        api: () =>
          Response.json({
            gmetadata: [{ gid: 1, title: API_TITLES.title, title_jpn: "" }],
          }),
      },
    );

    expect((await askGallery(GID, GALLERY.token))?.title).toBe(
      '[Stand-in Circle (Made-up Artist)] A Gallery of the Tests: "Part 1/2" & More? [English]',
    );
  });

  it.each([
    ["the API's error", () => new Response(gdataAnswer(1, "ffffffffff"))],
    ["an answer that is no JSON", () => new Response("<html>")],
    ["an answer without a gallery", () => Response.json({ gmetadata: [] })],
  ])("is none, where the API gives %s", async (_, api) => {
    await standIns({}, { api });

    expect(await askGallery(GID, GALLERY.token)).toBeNull();
  });
});

describe("a name of a file", () => {
  it("writes what Windows refuses as its full-width forms", () => {
    expect(sanitizeFileName('a/b\\c:d*e?f"g<h>i|j')).toBe(
      "a／b＼c：d＊e？f＂g＜h＞i｜j",
    );
  });

  it("drops control characters, folds white space, and ends with no dot or space", () => {
    expect(sanitizeFileName("  a\u0001b \t\n c ... ")).toBe("ab c");
  });

  it("is the title, the gallery and the torrent's extension", () => {
    expect(torrentTargetName("A: B", "12", "0a1b2c3d4e", "file.name.zip")).toBe(
      "A： B [GID 12 GT 0a1b2c3d4e].zip",
    );
  });

  it.each([
    ["file.7z", ".7z"],
    ["file.tar", ".tar"],
    ["a folder", ""],
    ["Vol. 1.12345", ""],
    ["file.toolongext", ""],
  ])("keeps the extension of %j as %j", (torrentName, extension) => {
    expect(torrentTargetName("T", "1", "0a1b2c3d4e", torrentName)).toBe(
      `T [GID 1 GT 0a1b2c3d4e]${extension}`,
    );
  });
});

describe("character references", () => {
  it("are decoded by number and by the names of HTML's escaping", () => {
    expect(decodeEntities("&amp;&lt;&gt;&quot;&apos;&#39;&#x2605;&#X2605;&nbsp;")).toBe(
      "&<>\"''★★\u00a0",
    );
  });

  it("are left as written where the name is another, or the number is no character", () => {
    expect(decodeEntities("&eacute; &#0; &#xd800; &amp")).toBe(
      "&eacute; \ufffd \ufffd &amp",
    );
  });

  it("are no HTML: a tag stays text", () => {
    expect(decodeEntities("<b>bold</b> &lt;i&gt;")).toBe("<b>bold</b> <i>");
  });
});

describe("a torrent's address", () => {
  it.each(HOSTS)(
    "is where %s serves its torrents, of whichever gallery, with the account's step or without",
    (host) => {
      for (const torrent of [TORRENT, UPDATED.torrents[0]]) {
        expect(isTorrentAddress(addressOf(torrent, host))).toBe(true);
        expect(isTorrentAddress(hrefOf(torrent, host))).toBe(true);
      }
    },
  );

  it.each([
    ["of another host", ADDRESS.replace("ehtracker.org", "ehtracker.org.example")],
    ["of plain http", ADDRESS.replace("https:", "http:")],
    ["with a query", `${ADDRESS}?x=1`],
    [
      "of another path",
      `https://ehtracker.org/other/${GID}/k/${"1".repeat(40)}.torrent`,
    ],
    [
      "of the other site's path",
      addressOf(TORRENT, "exhentai.org").replace("/torrent/", "/get/"),
    ],
    [
      "of another page of ExHentai's",
      addressOf(TORRENT, "exhentai.org").replace("/torrent/", "/g/"),
    ],
    ["with a step too many", ADDRESS.replace(ACCOUNT, `${ACCOUNT}/more`)],
    ["of no torrent", ADDRESS.replace(".torrent", ".zip")],
    ["of no gallery", ADDRESS.replace(`/${GID}/`, "/12a/")],
    ["that is no text", 12],
  ])("is refused %s", (_, url) => {
    expect(isTorrentAddress(url)).toBe(false);
  });
});
