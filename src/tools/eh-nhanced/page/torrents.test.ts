import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../../test/browser";
import {
  addressOf,
  GALLERY,
  gdataAnswer,
  hrefOf,
  OUTDATED,
  searchPage,
  type StandInGallery,
  type StandInTorrent,
  TORRENTS,
  torrentFile,
  torrentsPage,
  UPDATED,
  WITHOUT,
} from "../../../test/e-hentai";
import { fakeTransmission } from "../../../test/fake-transmission";
import { fakePorts } from "../../../test/ports";
import { showPage } from "../../../test/show-page";
import { listen } from "../messages";
import * as settings from "../settings";
import type { TorrentAsk } from "../torrent";
import { start } from "./main";
import { askTorrents, installTorrentButtons, readTorrents } from "./torrents";

const PAGE = `/gallerytorrents.php?gid=${GALLERY.gid}&t=${GALLERY.token}`;

/** Show the gallery's torrents at `path`, as the content script meets them. */
function shown(path = PAGE, gallery: StandInGallery = GALLERY) {
  history.replaceState(null, "", path);
  showPage(torrentsPage({ gallery }));
}

/** The button of a torrent, by its file's name. */
const buttonOf = (torrent: StandInTorrent) =>
  screen.getByRole<HTMLInputElement>("button", {
    name: `Send ${torrent.name} to Transmission`,
  });

/** The line under a torrent's link, which says how its sending goes. */
const lineOf = (torrent: StandInTorrent) =>
  buttonOf(torrent).parentElement?.querySelector(".nexh-tr-status");

describe("the buttons of a gallery's torrents", () => {
  it("are one before each torrent's link, in the script's look, with a line after it", async () => {
    shown();

    await start();

    for (const torrent of TORRENTS) {
      const button = buttonOf(torrent);
      expect(button).toHaveValue("⤓");
      expect(button).toHaveAttribute("title", "Send to Transmission");
      expect(button).toHaveClass("nexh-tr-btn");
      const link = button.nextElementSibling;
      expect(link).toHaveTextContent(torrent.name);
      expect(link?.nextElementSibling).toHaveClass("nexh-tr-status");
      expect(link?.nextElementSibling).toBeEmptyDOMElement();
    }
    // The gear is there too.
    expect(
      screen.getByRole("button", { name: "EH nHanced settings" }),
    ).toBeInTheDocument();
  });

  it("are called after the application chosen, also once the owner chooses the other one", async () => {
    await settings.set("torrentApp", "qbittorrent");
    shown();
    await start();
    const [torrent] = TORRENTS;
    const button = screen.getByRole("button", {
      name: `Send ${torrent.name} to qBittorrent`,
    });
    expect(button).toHaveAttribute("title", "Send to qBittorrent");

    await settings.set("torrentApp", "transmission");

    await vi.waitFor(() => expect(buttonOf(torrent)).toBe(button));
    expect(button).toHaveAttribute("title", "Send to Transmission");
    expect(screen.queryAllByTitle("Send to qBittorrent")).toEqual([]);
  });

  it("are none where the page's address names no gallery", () => {
    shown(`/gallerytorrents.php?gid=${GALLERY.gid}`);

    installTorrentButtons(vi.fn());

    expect(screen.queryAllByRole("button", { name: /to Transmission$/ })).toEqual([]);
  });

  it.each(["e-hentai.org", "exhentai.org"] as const)(
    "ask for the address of the link's onclick on %s, which the site gives a signed-in account, with the gallery and the heading",
    (host) => {
      history.replaceState(null, "", PAGE);
      showPage(torrentsPage({ host }));
      const [first, second] = TORRENTS;
      // The second's link has no onclick: its href is the address.
      [...document.querySelectorAll("#torrentinfo a")]
        .find((a) => a.textContent === second.name)
        ?.removeAttribute("onclick");
      const send = vi.fn((_ask: TorrentAsk) => new Promise<string>(() => undefined));
      installTorrentButtons(send);

      fireEvent.click(buttonOf(first));
      fireEvent.click(buttonOf(second));

      expect(send.mock.calls.map(([ask]) => ask)).toEqual([
        {
          url: addressOf(first, host),
          gid: String(GALLERY.gid),
          token: GALLERY.token,
          heading: GALLERY.title,
        },
        {
          url: hrefOf(second, host),
          gid: String(GALLERY.gid),
          token: GALLERY.token,
          heading: GALLERY.title,
        },
      ]);
    },
  );

  it("are off while the sending is under way, and the line says each step, then what came of it", async () => {
    shown();
    let steps: (words: string) => void = () => undefined;
    let end: (words: string) => void = () => undefined;
    const asked = vi.fn(
      (_ask: TorrentAsk, onStep: (words: string) => void) =>
        new Promise<string>((resolve) => {
          steps = onStep;
          end = resolve;
        }),
    );
    installTorrentButtons(asked);
    const [torrent] = TORRENTS;

    fireEvent.click(buttonOf(torrent));
    steps("Downloading torrent…");

    expect(buttonOf(torrent)).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(buttonOf(torrent));
    expect(asked).toHaveBeenCalledTimes(1);
    expect(lineOf(torrent)).toHaveTextContent("Downloading torrent…");
    expect(lineOf(torrent)).not.toHaveClass("done");
    expect(lineOf(torrent)).toHaveAttribute("role", "status");

    end('Added as "the name".');

    await vi.waitFor(() =>
      expect(buttonOf(torrent)).toHaveAttribute("aria-disabled", "false"),
    );
    expect(lineOf(torrent)).toHaveTextContent('Added as "the name".');
    expect(lineOf(torrent)).toHaveClass("done");
    expect(lineOf(torrent)).not.toHaveClass("error");
  });

  it("say what stood in the way as an error", async () => {
    shown();
    installTorrentButtons(() =>
      Promise.reject(new Error("Torrent download failed (HTTP 404).")),
    );
    const [torrent] = TORRENTS;

    fireEvent.click(buttonOf(torrent));

    await vi.waitFor(() =>
      expect(lineOf(torrent)).toHaveTextContent("Torrent download failed (HTTP 404)."),
    );
    expect(lineOf(torrent)).toHaveClass("error");
    expect(buttonOf(torrent)).toHaveAttribute("aria-disabled", "false");
  });

  it("say where a link goes that the extension does not send, and ask nothing, the rest of its address left out", async () => {
    shown();
    const [first, second] = TORRENTS;
    const linkOf = (torrent: StandInTorrent) =>
      [...document.querySelectorAll("#torrentinfo a")].find(
        (a) => a.textContent === torrent.name,
      );
    linkOf(first)?.setAttribute(
      "onclick",
      `document.location='https://exhentai.org/archive/${GALLERY.gid}/${first.hash}.torrent?p=accountkey'; return false`,
    );
    // The tracker's, and no torrent's.
    linkOf(second)?.setAttribute(
      "onclick",
      `document.location='https://ehtracker.org/get/${GALLERY.gid}/accountkey'; return false`,
    );
    const send = vi.fn(() => Promise.resolve("sent"));
    installTorrentButtons(send);

    fireEvent.click(buttonOf(first));
    fireEvent.click(buttonOf(second));

    expect(send).not.toHaveBeenCalled();
    expect(lineOf(first)).toHaveTextContent(
      "Not sent: the extension sends only a torrent of ehtracker.org/get/ or exhentai.org/torrent/, and this link goes to exhentai.org/archive/…?….",
    );
    expect(lineOf(first)).not.toHaveTextContent("accountkey");
    expect(lineOf(first)).toHaveClass("error");
    expect(lineOf(second)).toHaveTextContent("this link goes to ehtracker.org/get/….");
    expect(buttonOf(first)).toHaveAttribute("aria-disabled", "false");
  });

  it("ask for a torrent with the number of the gallery's first version, which the background script looks into", () => {
    shown(`/gallerytorrents.php?gid=${UPDATED.gid}&t=${UPDATED.token}`, UPDATED);
    const send = vi.fn((_ask: TorrentAsk) => new Promise<string>(() => undefined));
    installTorrentButtons(send);

    for (const torrent of UPDATED.torrents) fireEvent.click(buttonOf(torrent));

    expect(send.mock.calls.map(([ask]) => [ask.url, ask.gid])).toEqual(
      UPDATED.torrents.map((torrent) => [addressOf(torrent), String(UPDATED.gid)]),
    );
  });

  it("say so where the page's address names no gallery as the site writes one", () => {
    shown(`/gallerytorrents.php?gid=${GALLERY.gid}&t=not-a-token`);
    const send = vi.fn(() => Promise.resolve("sent"));
    installTorrentButtons(send);
    const [torrent] = TORRENTS;

    fireEvent.click(buttonOf(torrent));

    expect(send).not.toHaveBeenCalled();
    expect(lineOf(torrent)).toHaveTextContent(
      "Not sent: the page's address does not name a gallery as the site writes one.",
    );
  });

  it("have the background script send the torrent, and say it in the page", async () => {
    const url = "http://localhost:9091/transmission/rpc";
    await settings.setTransmission({ url, downloadDir: "/downloads" });
    vi.spyOn(promised.permissions, "contains").mockResolvedValue(true);
    const [torrent] = TORRENTS;
    const transmission = fakeTransmission(url, {}, (asked) =>
      asked === addressOf(torrent)
        ? new Response(torrentFile(torrent.name))
        : new Response(gdataAnswer(GALLERY.gid, GALLERY.token)),
    );
    // The background script, in the same test: the page connects to it.
    listen();
    fakePorts({
      id: fakeBrowser.runtime.id,
      url: `https://e-hentai.org${PAGE}`,
      tab: { id: 3, cookieStoreId: "firefox-default" },
    });
    shown();
    await start();

    fireEvent.click(buttonOf(torrent));

    await vi.waitFor(() =>
      expect(lineOf(torrent)).toHaveTextContent(
        /^Added as ".+ \[GID 1234567 GT 0a1b2c3d4e\]\.zip"\.$/,
      ),
    );
    expect(transmission.added).toEqual([
      { metainfo: expect.any(String), downloadDir: "/downloads" },
    ]);
  });
});

describe("a gallery's torrents, read from the site's page of them", () => {
  const read = (html: string) =>
    readTorrents(new DOMParser().parseFromString(html, "text/html"));

  it("are each with what the site says of it, the outdated ones told from the others", () => {
    expect(read(torrentsPage({ gallery: UPDATED }))).toEqual({
      heading: UPDATED.title,
      torrents: [
        expect.objectContaining({
          name: "[Paper Crane] Landscapes Vol. 3 (new).zip",
          url: addressOf(UPDATED.torrents[0]),
          posted: "2026-12-31 17:02",
          size: "348.9 MiB",
          seeds: "2",
          peers: "12",
          outdated: false,
        }),
        expect.objectContaining({
          name: "[Paper Crane] Landscapes Vol. 3 (first).zip",
          url: addressOf(UPDATED.torrents[1]),
          outdated: true,
        }),
      ],
    });
  });

  it("are several, one that is outdated, or none", () => {
    const outdated = (gallery: StandInGallery) =>
      read(torrentsPage({ gallery }))?.torrents.map((torrent) => torrent.outdated);

    expect(outdated(GALLERY)).toEqual([false, false]);
    expect(outdated(OUTDATED)).toEqual([true]);
    expect(outdated(WITHOUT)).toEqual([]);
  });

  it.each([
    ["a login", "<html><body><form><input name='UserName'></form></body></html>"],
    ["the search", searchPage()],
    ["an empty answer", ""],
  ])("are not read from %s", (_, html) => {
    expect(read(html)).toBeNull();
  });

  it("are asked for at the site one is on, with its session, and read", async () => {
    const asked = vi.fn(async (_address: string, _init?: RequestInit) =>
      Promise.resolve(new Response(torrentsPage())),
    );
    vi.stubGlobal("fetch", asked);

    const { torrents } = await askTorrents({
      gid: String(GALLERY.gid),
      token: GALLERY.token,
    });

    expect(torrents).toHaveLength(2);
    expect(asked.mock.calls).toEqual([
      [
        `${location.origin}${PAGE}`,
        expect.objectContaining({ credentials: "same-origin" }),
      ],
    ]);
  });

  it.each([
    ["the site did not answer.", () => Promise.reject(new TypeError("NetworkError"))],
    [
      "the site answered with an error (HTTP 503).",
      () => Promise.resolve(new Response("", { status: 503 })),
    ],
    [
      "the site answered with another page.",
      () => Promise.resolve(new Response("<html>Please log in.</html>")),
    ],
  ])("say that they could not be read: %s", async (why, answer) => {
    vi.stubGlobal("fetch", answer);

    await expect(askTorrents({ gid: "1", token: GALLERY.token })).rejects.toThrow(
      `The gallery's torrents could not be read: ${why}`,
    );
  });
});
