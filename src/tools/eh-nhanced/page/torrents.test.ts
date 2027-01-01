import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../../test/browser";
import {
  addressOf,
  GALLERY,
  gdataAnswer,
  type StandInGallery,
  type StandInTorrent,
  TORRENTS,
  torrentFile,
  torrentsPage,
  UPDATED,
} from "../../../test/e-hentai";
import { fakeTransmission } from "../../../test/fake-transmission";
import { fakePorts } from "../../../test/ports";
import { showPage } from "../../../test/show-page";
import { listen } from "../messages";
import * as settings from "../settings";
import type { TorrentAsk } from "../torrent";
import { start } from "./main";
import { installTorrentButtons } from "./torrents";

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

  it("are none where the page's address names no gallery", () => {
    shown(`/gallerytorrents.php?gid=${GALLERY.gid}`);

    installTorrentButtons(vi.fn());

    expect(screen.queryAllByRole("button", { name: /to Transmission$/ })).toEqual([]);
  });

  it("ask for the address of the link's onclick, which the site gives a signed-in account, with the gallery and the heading", () => {
    shown();
    const [first, second] = TORRENTS;
    const personal = `https://ehtracker.org/get/${GALLERY.gid}/personalkey/${first.hash}.torrent`;
    const link = [...document.querySelectorAll("#torrentinfo a")].find(
      (a) => a.textContent === first.name,
    );
    link?.setAttribute("onclick", `document.location='${personal}'; return false`);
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
        url: personal,
        gid: String(GALLERY.gid),
        token: GALLERY.token,
        heading: GALLERY.title,
      },
      {
        url: addressOf(second),
        gid: String(GALLERY.gid),
        token: GALLERY.token,
        heading: GALLERY.title,
      },
    ]);
  });

  it("are off while the sending is under way, and the line says each step, then what came of it", async () => {
    shown();
    let steps: (words: string) => void = () => undefined;
    let end: (words: string) => void = () => undefined;
    installTorrentButtons(
      (_ask, onStep) =>
        new Promise<string>((resolve) => {
          steps = onStep;
          end = resolve;
        }),
    );
    const [torrent] = TORRENTS;

    fireEvent.click(buttonOf(torrent));
    steps("Downloading torrent…");

    expect(buttonOf(torrent)).toBeDisabled();
    expect(lineOf(torrent)).toHaveTextContent("Downloading torrent…");
    expect(lineOf(torrent)).not.toHaveClass("done");
    expect(lineOf(torrent)).toHaveAttribute("role", "status");

    end('Added as "the name".');

    await vi.waitFor(() => expect(buttonOf(torrent)).toBeEnabled());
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
    expect(buttonOf(torrent)).toBeEnabled();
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
      `document.location='https://exhentai.org/torrent/${GALLERY.gid}/${first.hash}.torrent?p=accountkey'; return false`,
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
      "Not sent: the extension sends only a torrent of ehtracker.org/get/, and this link goes to exhentai.org/torrent/…?….",
    );
    expect(lineOf(first)).not.toHaveTextContent("accountkey");
    expect(lineOf(first)).toHaveClass("error");
    expect(lineOf(second)).toHaveTextContent("this link goes to ehtracker.org/get/….");
    expect(buttonOf(first)).toBeEnabled();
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
