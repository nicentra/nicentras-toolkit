import { beforeEach, describe, expect, it, vi } from "vitest";
import { promised } from "../../test/browser";
import {
  API_TITLES,
  DECODED_TITLE_JPN,
  GALLERY,
  gdataAnswer,
  TORRENTS,
  torrentFile,
} from "../../test/e-hentai";
import { fakeTransmission } from "../../test/fake-transmission";
import type { TransmissionOptions } from "../../test/transmission";
import * as settings from "./settings";
import {
  decodeEntities,
  galleryTitle,
  isTorrentAddress,
  sanitizeFileName,
  sendTorrent,
  testTransmission,
  torrentTargetName,
} from "./torrent";
import { Failure } from "./transmission";

const [TORRENT] = TORRENTS;
const ADDRESS = `https://ehtracker.org/get/${GALLERY.gid}/${TORRENT.key}/${TORRENT.hash}.torrent`;
const GID = String(GALLERY.gid);
const ASK = { url: ADDRESS, gid: GID, token: GALLERY.token, heading: GALLERY.title };
const PASSWORD = "a made up password";

/** The name the torrent is given: the Japanese title, the gallery, and the torrent's extension. */
const TARGET = `[スタンドイン・サークル (架空の作家)] テストの画廊： ＂第1／2部＂ & その他？ ★' [GID ${GID} GT ${GALLERY.token}].zip`;

/** Transmission at an address of its own for each test, whose session is not known yet. */
let port = 19_000;

type Site = {
  /** What the tracker answers, where it is not the torrent. */
  tracker?: () => Response;
  /** What the API answers, where it is not the gallery's metadata. */
  api?: () => Response;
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
  return fakeTransmission(url, options, async (address, init) => {
    if (address === ADDRESS)
      return site.tracker?.() ?? new Response(torrentFile(TORRENT.name));
    if (address === "https://api.e-hentai.org/api.php") {
      if (site.api) return site.api();
      const { gidlist } = JSON.parse(init.body as string) as {
        gidlist: [number, string][];
      };
      const [[gid, token] = [0, ""]] = gidlist;
      return new Response(gdataAnswer(gid, token));
    }
    throw new TypeError("NetworkError when attempting to fetch resource.");
  });
}

/** Firefox's leave: everything at install, and no other host. */
function leave({ tracker = true, transmission = true } = {}) {
  vi.spyOn(promised.permissions, "contains").mockImplementation(async ({ origins }) =>
    (origins ?? []).every((origin) =>
      origin === "https://ehtracker.org/*"
        ? tracker
        : origin === "http://localhost/*"
          ? transmission
          : false,
    ),
  );
}

/** Send the torrent as the page asks it, from a tab of `store` (outside containers); and the steps said. */
async function send(
  ask = ASK,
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
        "Not sent: the extension may not reach Transmission's address yet. Allow it in EH nHanced's settings, under Transmission.",
      ),
    );
    expect(transmission.requests).toEqual([]);
  });

  it("is not sent where Firefox does not let the extension download from the tracker", async () => {
    leave({ tracker: false });
    const transmission = await standIns();

    const { said } = await send();

    expect(said).toEqual(
      new Failure(
        "Not sent: Firefox does not let the extension download from ehtracker.org. Allow it in EH nHanced's settings.",
      ),
    );
    expect(transmission.requests).toEqual([]);
  });
});

describe("the test of the connection", () => {
  it("says Transmission's version and its protocol", async () => {
    await standIns();

    expect(await testTransmission()).toEqual({
      connected: true,
      words: "Connected to Transmission 4.1.0 (stand-in) (JSON-RPC).",
    });
  });

  it("says the old protocol of an older Transmission", async () => {
    await standIns({ rpcVersion: "5.4.0", version: "4.0.6 (stand-in)" });

    expect(await testTransmission()).toEqual({
      connected: true,
      words: "Connected to Transmission 4.0.6 (stand-in) (legacy RPC).",
    });
  });

  it("says what stood in the way", async () => {
    await standIns({ username: "owner", password: PASSWORD });

    expect(await testTransmission()).toEqual({
      connected: false,
      words: "Transmission rejected the username or password.",
    });
  });

  it("asks nothing where the extension may not reach the address", async () => {
    const transmission = await standIns({}, {}, { url: "http://nas.local:9091/rpc" });

    expect(await testTransmission()).toEqual({
      connected: false,
      words: "The extension may not reach that address yet: allow it first.",
    });
    expect(transmission.requests).toEqual([]);
  });
});

describe("the gallery's title", () => {
  it("is the API's Japanese title, its references decoded, asked without the browser's cookies", async () => {
    const transmission = await standIns();

    expect(await galleryTitle(GID, GALLERY.token, "the heading")).toBe(
      DECODED_TITLE_JPN,
    );
    const [asked] = transmission.requests;
    expect(asked?.init).toMatchObject({ method: "POST", credentials: "omit" });
    expect(JSON.parse(asked?.init.body as string)).toEqual({
      method: "gdata",
      gidlist: [[GALLERY.gid, GALLERY.token]],
      namespace: 1,
    });
  });

  it("is the romanized title where the gallery has no Japanese one", async () => {
    await standIns(
      {},
      {
        api: () =>
          Response.json({
            gmetadata: [{ gid: 1, title: API_TITLES.title, title_jpn: "" }],
          }),
      },
    );

    expect(await galleryTitle(GID, GALLERY.token, "the heading")).toBe(
      '[Stand-in Circle (Made-up Artist)] A Gallery of the Tests: "Part 1/2" & More? [English]',
    );
  });

  it.each([
    ["the API's error", () => new Response(gdataAnswer(1, "ffffffffff"))],
    ["an answer that is no JSON", () => new Response("<html>")],
    [
      "an empty title",
      () => Response.json({ gmetadata: [{ title: "  ", title_jpn: "" }] }),
    ],
  ])("is the page's heading, where the API gives %s", async (_, api) => {
    await standIns({}, { api });

    expect(await galleryTitle(GID, GALLERY.token, "  the heading  ")).toBe(
      "the heading",
    );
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
  it("is the tracker's, of the gallery", () => {
    expect(isTorrentAddress(ADDRESS, GID)).toBe(true);
  });

  it.each([
    ["of another gallery", ADDRESS, "7654321"],
    ["of another host", ADDRESS.replace("ehtracker.org", "ehtracker.org.example"), GID],
    ["of plain http", ADDRESS.replace("https:", "http:"), GID],
    ["with a query", `${ADDRESS}?x=1`, GID],
    [
      "of another path",
      `https://ehtracker.org/other/${GID}/k/${"1".repeat(40)}.torrent`,
      GID,
    ],
    ["of no torrent", ADDRESS.replace(".torrent", ".zip"), GID],
    ["of no gallery", ADDRESS, "12a"],
  ])("is refused %s", (_, url, gid) => {
    expect(isTorrentAddress(url, gid)).toBe(false);
  });
});
