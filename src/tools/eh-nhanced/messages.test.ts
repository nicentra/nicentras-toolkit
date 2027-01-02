import { beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import contentScript from "../../entrypoints/eh-nhanced.content";
import { promised } from "../../test/browser";
import {
  addressOf,
  GALLERY,
  gdataAnswer,
  TORRENTS,
  torrentFile,
  UPDATED,
} from "../../test/e-hentai";
import { fakeLanraragi } from "../../test/fake-lanraragi";
import { fakeTransmission } from "../../test/fake-transmission";
import { fakePorts } from "../../test/ports";
import { ASKED, keepLanraragi, LIBRARY, VERSIONS } from "./library";
import {
  artistsIn,
  ask,
  askSendTorrent,
  type Heard,
  listen,
  MOST_GALLERIES,
  MOST_TYPED,
} from "./messages";
import * as settings from "./settings";
import { SITES } from "./site";

const OPEN = { tool: "eh-nhanced", ask: "openOptions" };
const SUGGEST = { tool: "eh-nhanced", ask: "suggest", text: "tes" };
const FROM_SITE = {
  id: fakeBrowser.runtime.id,
  url: "https://e-hentai.org/?f_search=a%3Atest",
};
const OPTIONS = browser.runtime.getURL("/options.html");

/**
 * The API's answer to `a:tes`, as the real API gave it on 2026-12-20: the
 * keys are the tags' ids, and their order is the ranking, which is not the
 * order of their numbers.
 */
const TAGSUGGEST = String.raw`{"tags":{"2407":{"ns":"artist","tn":"azuma tesshin"},"108626":{"ns":"artist","tn":"testa"},"415161":{"ns":"artist","tn":"tes \"the\" mel"},"259861":{"ns":"artist","tn":"tes"}}}`;

/** What the listener answers `message` from `sender`, or undefined where it does not. */
async function asked(message: unknown, sender: object) {
  listen();
  const [answer] = await fakeBrowser.runtime.onMessage.trigger(
    message,
    sender,
    () => undefined,
  );
  return (await answer) as unknown;
}

let api: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  api = vi.fn<typeof fetch>(async () => new Response(TAGSUGGEST, { status: 200 }));
  vi.stubGlobal("fetch", api);
});

describe("the background's answer to the sites' pages", () => {
  it("gives the artists the API suggests, in the API's order", async () => {
    expect(await asked(SUGGEST, FROM_SITE)).toEqual([
      "azuma tesshin",
      "testa",
      'tes "the" mel',
      "tes",
    ]);
  });

  it("asks the API as the user script does, without the browser's cookies", async () => {
    await asked(SUGGEST, { ...FROM_SITE, url: "https://exhentai.org/" });

    expect(api).toHaveBeenCalledOnce();
    const [address, request] = api.mock.calls[0] ?? [];
    expect(address).toBe("https://api.e-hentai.org/api.php");
    expect(request).toMatchObject({ method: "POST", credentials: "omit" });
    expect(JSON.parse(request?.body as string)).toEqual({
      method: "tagsuggest",
      text: "a:tes",
    });
  });

  it("fails where the API fails, so that the page offers the list alone", async () => {
    api.mockResolvedValue(new Response("", { status: 503 }));

    await expect(asked(SUGGEST, FROM_SITE)).rejects.toThrow("503");
  });

  it("shows the tool's section of the options page", async () => {
    await asked(OPEN, FROM_SITE);

    const tabs = await browser.tabs.query({});
    expect(tabs.filter((tab) => tab.url?.startsWith(OPTIONS))).toEqual([
      expect.objectContaining({ url: `${OPTIONS}#eh-nhanced`, active: true }),
    ]);
  });

  it.each([
    ["another tool's message", { ...SUGGEST, tool: "danbooru-nhanced" }],
    ["a kind it does not know", { tool: "eh-nhanced", ask: "addTorrent", text: "x" }],
    ["a field it does not know", { ...SUGGEST, url: "https://example.org/" }],
    ["a field the kind does not take", { ...OPEN, text: "tes" }],
    ["a message without its field", { tool: "eh-nhanced", ask: "suggest" }],
    ["text that is no text", { ...SUGGEST, text: ["tes"] }],
    ["text longer than a search", { ...SUGGEST, text: "t".repeat(MOST_TYPED + 1) }],
    ["a kind of the object's own", { tool: "eh-nhanced", ask: "constructor" }],
    ["no object", "suggest"],
    ["a list", [SUGGEST]],
    ["nothing", null],
  ])("refuses %s", async (_, message) => {
    expect(await asked(message, FROM_SITE)).toBeUndefined();
    expect(api).not.toHaveBeenCalled();
  });

  it("takes text as long as a search", async () => {
    await asked({ ...SUGGEST, text: "t".repeat(MOST_TYPED) }, FROM_SITE);

    expect(api).toHaveBeenCalledOnce();
  });

  it.each([
    ["another extension", { ...FROM_SITE, id: "someone-else@example.org" }],
    ["a page of another site", { ...FROM_SITE, url: "https://example.org/" }],
    ["the forums of the site", { ...FROM_SITE, url: "https://forums.e-hentai.org/" }],
    [
      "a site that only begins like the site",
      { ...FROM_SITE, url: "https://e-hentai.org.example.org/" },
    ],
    ["a page of plain http", { ...FROM_SITE, url: "http://e-hentai.org/" }],
    ["a sender with no page", { id: FROM_SITE.id }],
  ])("refuses a message from %s", async (_, sender) => {
    expect(await asked(SUGGEST, sender)).toBeUndefined();
    expect(api).not.toHaveBeenCalled();
  });

  it("answers every page the content script runs on", () => {
    const { matches } = contentScript;
    const pages = Array.isArray(matches) ? matches : [];

    expect(pages).not.toEqual([]);
    for (const match of pages)
      expect(SITES).toContain(new URL(match.replaceAll("*", "x")).origin);
  });
});

describe("the artists in the API's answer", () => {
  it("are only the artists, in the order they are written", () => {
    expect(
      artistsIn(
        '{"tags":{"9":{"ns":"female","tn":"stockings"},"3":{"ns":"artist","tn":"b"},"1":{"ns":"artist", "tn" : "a"}}}',
      ),
    ).toEqual(["b", "a"]);
  });

  it("are none in an answer that has none", () => {
    expect(artistsIn('{"tags":[]}')).toEqual([]);
    expect(artistsIn("<html>")).toEqual([]);
  });
});

const [TORRENT] = TORRENTS;
const ADDRESS = addressOf(TORRENT);
const SEND = {
  tool: "eh-nhanced",
  ask: "sendTorrent",
  url: ADDRESS,
  gid: String(GALLERY.gid),
  token: GALLERY.token,
  heading: GALLERY.title,
};
/** The content script on a gallery's torrents, in a tab outside containers. */
const FROM_TORRENTS = {
  id: fakeBrowser.runtime.id,
  url: `https://e-hentai.org/gallerytorrents.php?gid=${GALLERY.gid}&t=${GALLERY.token}`,
  tab: { id: 7, cookieStoreId: "firefox-default" },
};
const FROM_OPTIONS = { id: fakeBrowser.runtime.id, url: OPTIONS };
const PASSWORD = "a made up password";

/**
 * Transmission, the tracker and the API in place of `fetch`, Transmission's
 * settings kept, and Firefox's leave for all three.
 */
async function standIns() {
  const url = "http://localhost:9091/transmission/rpc";
  await settings.setTransmission({ url, username: "owner", password: PASSWORD });
  vi.spyOn(promised.permissions, "contains").mockResolvedValue(true);
  return fakeTransmission(
    url,
    { username: "owner", password: PASSWORD },
    (address, init) => {
      if (address === ADDRESS) return new Response(torrentFile(TORRENT.name));
      const { gidlist } = JSON.parse(init.body as string) as {
        gidlist: [[number, string]];
      };
      return new Response(gdataAnswer(...gidlist[0]));
    },
  );
}

/**
 * Connect to the background script from `sender` and send `message` on the
 * port; what came back over it, and whether the background script closed it.
 */
async function overPort(message: unknown, sender: object = FROM_TORRENTS) {
  listen();
  fakePorts(sender);
  const port = browser.runtime.connect({ name: "eh-nhanced" });
  const heard: unknown[] = [];
  let closed = false;
  port.onMessage.addListener((said: unknown) => {
    heard.push(said);
  });
  port.onDisconnect.addListener(() => {
    closed = true;
  });
  port.postMessage(message);
  await vi.waitFor(() =>
    expect(
      closed ||
        heard.some((said) => "done" in (said as Heard) || "failed" in (said as Heard)),
    ).toBe(true),
  );
  return { heard, closed };
}

describe("a torrent sent over a port", () => {
  it("is sent, and each step said, then what came of it", async () => {
    const transmission = await standIns();

    const { heard } = await overPort(SEND);

    expect(heard).toEqual([
      { step: "Downloading torrent…" },
      { step: "Adding to Transmission…" },
      { step: "Renaming…" },
      {
        done: expect.stringMatching(
          /^Added as ".+ \[GID 1234567 GT 0a1b2c3d4e\]\.zip"\.$/,
        ),
      },
    ]);
    expect(transmission.added).toHaveLength(1);
    // Nothing of the settings goes back to the page.
    expect(JSON.stringify(heard)).not.toContain(PASSWORD);
    expect(JSON.stringify(heard)).not.toContain("9091");
  });

  it("says what stood in the way, in words", async () => {
    await standIns();
    const container = {
      ...FROM_TORRENTS,
      tab: { id: 7, cookieStoreId: "firefox-container-2" },
    };

    const { heard } = await overPort(SEND, container);

    expect(heard).toEqual([
      {
        failed:
          "Not sent: the extension downloads a torrent with the cookies of the tabs outside containers and private windows. Send it from such a tab.",
      },
    ]);
  });

  it("is not sent where it is another gallery's, whatever gallery the page names", async () => {
    const transmission = await standIns();

    const { heard } = await overPort({
      ...SEND,
      gid: String(UPDATED.gid),
      token: UPDATED.token,
    });

    expect(heard.at(-1)).toEqual({
      failed:
        "Not sent: this is a torrent of another gallery. The site's API does not list it for this one.",
    });
    expect(transmission.requests.map(({ address }) => address)).toEqual([
      "https://api.e-hentai.org/api.php",
    ]);
  });

  it("is said to the page as the steps come, and ends with what came of it", async () => {
    await standIns();
    listen();
    fakePorts(FROM_TORRENTS);
    const steps: string[] = [];

    const done = await askSendTorrent(
      { url: ADDRESS, gid: SEND.gid, token: SEND.token, heading: SEND.heading },
      (step) => steps.push(step),
    );

    expect(done).toMatch(/^Added as /);
    expect(steps).toEqual([
      "Downloading torrent…",
      "Adding to Transmission…",
      "Renaming…",
    ]);
  });

  it("is said to the page to have failed, where the background script does not take it", async () => {
    const transmission = await standIns();
    listen();
    fakePorts({ ...FROM_TORRENTS, url: "https://example.org/" });

    await expect(
      askSendTorrent(
        { url: ADDRESS, gid: SEND.gid, token: SEND.token, heading: SEND.heading },
        () => undefined,
      ),
    ).rejects.toThrow("The extension's background script did not answer.");
    expect(transmission.requests).toEqual([]);
  });

  it.each([
    [
      "an address of another host",
      { ...SEND, url: ADDRESS.replace("ehtracker.org", "example.org") },
    ],
    ["an address of plain http", { ...SEND, url: ADDRESS.replace("https:", "http:") }],
    [
      "an address that is no torrent",
      { ...SEND, url: ADDRESS.replace(".torrent", ".zip") },
    ],
    ["a gallery that is no number", { ...SEND, gid: "1234567x" }],
    ["a token of another form", { ...SEND, token: "0A1B2C3D4E" }],
    ["a token too long", { ...SEND, token: `${GALLERY.token}0` }],
    ["a heading too long", { ...SEND, heading: "t".repeat(1_001) }],
    ["a field too many", { ...SEND, cookies: "all of them" }],
    ["a field missing", (({ heading: _, ...rest }) => rest)(SEND)],
    ["another kind", { ...SEND, ask: "suggest" }],
    ["another tool's message", { ...SEND, tool: "media-toolkit" }],
  ])("is refused with %s, and the port closed", async (_, message) => {
    const transmission = await standIns();

    expect(await overPort(message)).toEqual({ heard: [], closed: true });
    expect(transmission.requests).toEqual([]);
  });

  it.each([
    [
      "another site",
      { ...FROM_TORRENTS, url: "https://example.org/gallerytorrents.php" },
    ],
    ["another extension", { ...FROM_TORRENTS, id: "someone-else@example.org" }],
    ["the extension's own page", { ...FROM_OPTIONS, tab: FROM_TORRENTS.tab }],
  ])("is refused from %s, and the port closed", async (_, sender) => {
    const transmission = await standIns();

    expect(await overPort(SEND, sender)).toEqual({ heard: [], closed: true });
    expect(transmission.requests).toEqual([]);
  });

  it("is refused as a message, which hears no step", async () => {
    const transmission = await standIns();

    expect(await asked(SEND, FROM_TORRENTS)).toBeUndefined();
    expect(transmission.requests).toEqual([]);
  });

  it("leaves another tool's port alone", async () => {
    listen();
    fakePorts(FROM_TORRENTS);

    const port = browser.runtime.connect({ name: "media-toolkit" });
    port.postMessage(SEND);
    await new Promise((resolve) => setTimeout(resolve, 10));

    // Not closed: its listener is another tool's to be.
    expect((port as unknown as { closed: boolean }).closed).toBe(false);
  });
});

describe("the test of the connection", () => {
  it("is answered for the options page", async () => {
    await standIns();

    expect(
      await asked(
        { tool: "eh-nhanced", ask: "testTorrentApp", app: "transmission" },
        FROM_OPTIONS,
      ),
    ).toEqual({
      connected: true,
      words: "Connected to Transmission 4.1.0 (stand-in) (JSON-RPC).",
    });
  });

  it.each([
    ["a content script", FROM_TORRENTS],
    ["another extension's page", { ...FROM_OPTIONS, id: "someone-else@example.org" }],
  ])("is refused for %s", async (_, sender) => {
    const transmission = await standIns();

    expect(
      await asked(
        { tool: "eh-nhanced", ask: "testTorrentApp", app: "transmission" },
        sender,
      ),
    ).toBeUndefined();
    expect(transmission.requests).toEqual([]);
  });

  it.each([
    ["an application it does not know", { app: "deluge" }],
    ["a name that every object has", { app: "constructor" }],
    ["no application", {}],
    ["a field too many", { app: "transmission", url: "http://localhost:1/" }],
  ])("is refused with %s", async (_, fields) => {
    const transmission = await standIns();

    expect(
      await asked(
        { tool: "eh-nhanced", ask: "testTorrentApp", ...fields },
        FROM_OPTIONS,
      ),
    ).toBeUndefined();
    expect(transmission.requests).toEqual([]);
  });

  it("is asked by the options page", async () => {
    await standIns();
    listen();
    const send = vi
      .spyOn(promised.runtime, "sendMessage")
      .mockResolvedValue({ connected: true, words: "Connected." });

    expect(await ask("testTorrentApp", { app: "transmission" })).toEqual({
      connected: true,
      words: "Connected.",
    });
    expect(send).toHaveBeenCalledWith({
      tool: "eh-nhanced",
      ask: "testTorrentApp",
      app: "transmission",
    });
  });
});

describe("the library asked about", () => {
  const HOME = "http://library.example:3000";
  const KEY = "a made up key";
  const OURS = { gid: String(GALLERY.gid), token: GALLERY.token };
  const NEWER = { gid: String(UPDATED.gid), token: UPDATED.token };
  const KNOWN = { tool: "eh-nhanced", ask: "known", galleries: [OURS, NEWER] };
  const OPEN_IT = { tool: "eh-nhanced", ask: "openArchive", gid: OURS.gid };
  const ASK_IT = { tool: "eh-nhanced", ask: "askLibrary" };

  const library = async () => {
    vi.spyOn(promised.permissions, "contains").mockResolvedValue(true);
    await keepLanraragi({ url: HOME, apiKey: KEY });
    return fakeLanraragi(HOME, { apiKey: KEY });
  };

  it("is asked for anew behind the answer, which is what is known already", async () => {
    await library();

    expect(await asked(KNOWN, FROM_SITE)).toEqual([]);
    await vi.waitFor(async () => expect(await VERSIONS.count()).toBe(1));

    const answer = await asked(KNOWN, FROM_SITE);
    expect(answer).toEqual([
      { gid: OURS.gid, mark: "have" },
      { gid: NEWER.gid, mark: "newer", posted: Date.UTC(2026, 7, 2, 9, 12) },
    ]);
    // Nothing of the settings goes to the page.
    expect(JSON.stringify(answer)).not.toContain("library.example");
  });

  it("is not asked for, nor anything kept, for a private window", async () => {
    const { requests } = await library();

    expect(
      await asked(KNOWN, { ...FROM_SITE, tab: { id: 7, incognito: true } }),
    ).toEqual([]);

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(requests).toEqual([]);
    expect(await ASKED.get()).toBeNull();
  });

  it("is asked for by the options page", async () => {
    await library();

    expect(await asked(ASK_IT, FROM_OPTIONS)).toMatchObject({ connected: true });
    expect((await LIBRARY.get())?.total).toBe(4);
  });

  const many = (count: number) => Array.from({ length: count }, () => OURS);

  it("is asked about 200 galleries at most", async () => {
    expect(
      await asked({ ...KNOWN, galleries: many(MOST_GALLERIES) }, FROM_SITE),
    ).toEqual([]);
    expect(
      await asked({ ...KNOWN, galleries: many(MOST_GALLERIES + 1) }, FROM_SITE),
    ).toBeUndefined();
  });

  it.each([
    ["galleries that are no list", { ...KNOWN, galleries: OURS }],
    ["a gallery without its token", { ...KNOWN, galleries: [{ gid: OURS.gid }] }],
    ["a number that is none", { ...KNOWN, galleries: [{ ...OURS, gid: "1x" }] }],
    ["a number that is no text", { ...KNOWN, galleries: [{ ...OURS, gid: 1 }] }],
    [
      "a token of another form",
      { ...KNOWN, galleries: [{ ...OURS, token: "../api" }] },
    ],
    ["more of a gallery", { ...KNOWN, galleries: [{ ...OURS, title: "x" }] }],
    ["a gallery that is none", { ...KNOWN, galleries: [null] }],
    ["a field too many", { ...KNOWN, url: HOME }],
    ["an address to open", { ...OPEN_IT, url: HOME }],
    ["an archive's id to open", { ...OPEN_IT, gid: "0".repeat(40) }],
    ["the asking, which is the options page's", ASK_IT],
  ])("is not, by the page, with %s", async (_, message) => {
    const { requests } = await library();
    const create = vi.spyOn(promised.tabs, "create");

    expect(await asked(message, FROM_SITE)).toBeUndefined();

    expect(requests).toEqual([]);
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    ["the options page", FROM_OPTIONS],
    ["a page of another site", { ...FROM_SITE, url: "https://example.org/" }],
    ["another extension", { ...FROM_SITE, id: "someone-else@example.org" }],
  ])("is told to no other sender, and opened for none: %s", async (_, sender) => {
    await library();

    expect(await asked(KNOWN, sender)).toBeUndefined();
    expect(await asked(OPEN_IT, sender)).toBeUndefined();
  });
});
