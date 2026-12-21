import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../../test/browser";
import { GALLERY, gdataAnswer, TORRENTS, torrentFile } from "../../../test/e-hentai";
import { torrentsPage } from "../../../test/e-hentai";
import { fakePorts } from "../../../test/ports";
import { showPage } from "../../../test/show-page";
import { fakeTransmission } from "../../../test/transmission";
import { listen } from "../messages";
import * as settings from "../settings";
import type { TorrentAsk } from "../torrent";
import { start } from "./main";
import { installTorrentButtons } from "./torrents";

const PAGE = `/gallerytorrents.php?gid=${GALLERY.gid}&t=${GALLERY.token}`;
const address = (torrent: (typeof TORRENTS)[number]) =>
  `https://ehtracker.org/get/${GALLERY.gid}/${torrent.key}/${torrent.hash}.torrent`;

/** Show the gallery's torrents at `path`, as the content script meets them. */
function shown(path = PAGE) {
  history.replaceState(null, "", path);
  showPage(torrentsPage());
}

/** The button of a torrent, by its file's name. */
const buttonOf = (torrent: (typeof TORRENTS)[number]) =>
  screen.getByRole<HTMLInputElement>("button", {
    name: `Send ${torrent.name} to Transmission`,
  });

/** The line under a torrent's link, which says how its sending goes. */
const lineOf = (torrent: (typeof TORRENTS)[number]) =>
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
        url: address(second),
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
    expect(lineOf(torrent)).toHaveAttribute("role", "status");

    end('Added as "the name".');

    await vi.waitFor(() => expect(buttonOf(torrent)).toBeEnabled());
    expect(lineOf(torrent)).toHaveTextContent('Added as "the name".');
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

  it("have the background script send the torrent, and say it in the page", async () => {
    const url = "http://localhost:9091/transmission/rpc";
    await settings.setTransmission({ url, downloadDir: "/downloads" });
    vi.spyOn(promised.permissions, "contains").mockResolvedValue(true);
    const [torrent] = TORRENTS;
    const transmission = fakeTransmission(url, {}, (asked) =>
      asked === address(torrent)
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
