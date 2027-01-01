import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCOUNT,
  GALLERY,
  galleryPage,
  newsPage,
  type StandInGallery,
  torrentsPage,
  UPDATED,
  WITHOUT,
} from "../../../test/e-hentai";
import { showPage } from "../../../test/show-page";
import type { TorrentAsk } from "../torrent";
import { installGalleryLink } from "./gallery";

const fetched = vi.fn<(address: string) => Promise<Response>>();

beforeEach(() => {
  fetched.mockReset();
  vi.stubGlobal("fetch", fetched);
});

/** Show a gallery's page, whose torrents page the site has as `torrents`. */
function shown(gallery: StandInGallery, torrents = torrentsPage({ gallery })) {
  history.replaceState(null, "", `/g/${gallery.gid}/${gallery.token}/`);
  showPage(galleryPage({ gallery }));
  fetched.mockImplementation(() => Promise.resolve(new Response(torrents)));
}

const link = () => screen.getByText(/^Torrent Download/);

/** Click the link; whether the click was left to the site. */
function click(init: MouseEventInit = {}): boolean {
  const reached = vi.fn();
  link().addEventListener("click", reached, { once: true });
  fireEvent.click(link(), init);
  return reached.mock.calls.length > 0;
}

describe("a gallery's link to its torrents", () => {
  it("opens the pop-up in place of the site's window, the outdated torrents last", async () => {
    shown(UPDATED);
    expect(installGalleryLink(vi.fn())).toBe(true);
    expect(fetched).not.toHaveBeenCalled();

    expect(click()).toBe(false);

    const dialog = await screen.findByRole("dialog", { name: "1 torrent" });
    expect(
      within(dialog)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "[Paper Crane] Landscapes Vol. 3 (new).zipPosted 2026-12-31 17:02348.9 MiB2 seeds12 peers",
      "[Paper Crane] Landscapes Vol. 3 (first).zipPosted 2026-08-02 09:12321.3 MiB1 seed0 peers",
    ]);
    expect(
      within(dialog).getByRole("link", { name: "Open the site's window" }),
    ).toHaveAttribute(
      "href",
      `${location.origin}/gallerytorrents.php?gid=${UPDATED.gid}&t=${UPDATED.token}`,
    );
  });

  it.each([
    ["Ctrl", { ctrlKey: true }],
    ["Shift", { shiftKey: true }],
    ["Alt", { altKey: true }],
    ["Meta", { metaKey: true }],
    ["the middle button", { button: 1 }],
  ])("leaves a click with %s to the site", (_, init) => {
    shown(GALLERY);
    installGalleryLink(vi.fn());

    expect(click(init)).toBe(true);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetched).not.toHaveBeenCalled();
  });

  it("says that a gallery has no torrents", async () => {
    shown(WITHOUT);
    installGalleryLink(vi.fn());

    click();

    expect(
      await screen.findByRole("dialog", { name: "No torrents" }),
    ).toBeInTheDocument();
  });

  it("says in the pop-up where the torrents could not be read", async () => {
    shown(GALLERY, "<html><body>Please log in.</body></html>");
    installGalleryLink(vi.fn());

    click();

    expect(
      await screen.findByText(
        "The gallery's torrents could not be read: the site answered with another page.",
      ),
    ).toBeInTheDocument();
  });

  it("says on the page what came of a sending, once the pop-up is closed", async () => {
    shown(UPDATED);
    let end: (words: string) => void = () => undefined;
    installGalleryLink(
      () =>
        new Promise<string>((resolve) => {
          end = resolve;
        }),
    );
    click();
    fireEvent.click(
      await screen.findByRole("button", { name: /\(new\)\.zip to Transmission$/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    end("Added.");

    expect(await screen.findByText("Added.")).toBeInTheDocument();
  });

  it("shows the account's key nowhere: not in the pop-up, and not where a link is refused", async () => {
    const [torrent] = UPDATED.torrents;
    const html = torrentsPage({ gallery: UPDATED }).replaceAll(
      `document.location='https://ehtracker.org/get/${torrent.gid}/`,
      "document.location='https://elsewhere.example/get/",
    );
    shown(UPDATED, html);
    const send = vi.fn((_ask: TorrentAsk) => Promise.resolve("sent"));
    installGalleryLink(send);
    click();

    fireEvent.click(
      await screen.findByRole("button", { name: /\(new\)\.zip to Transmission$/ }),
    );

    expect(screen.getByRole("dialog")).toHaveTextContent(
      "this link goes to elsewhere.example/get/…",
    );
    expect(html).toContain(ACCOUNT);
    for (const key of [ACCOUNT, torrent.key])
      expect(document.documentElement.outerHTML).not.toContain(key);
    expect(send).not.toHaveBeenCalled();
  });

  it("is none of another page's", () => {
    showPage(newsPage());

    expect(installGalleryLink(vi.fn())).toBe(false);
  });
});
