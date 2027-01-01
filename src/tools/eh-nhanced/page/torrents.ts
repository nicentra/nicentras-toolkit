// A gallery's torrents, as the site's page of them lists them
// (`/gallerytorrents.php`): read from that page where it is open, and from
// its answer where the search's list or a gallery's page asks for it on a
// click. And the page's own buttons, as the user script draws them
// (`installTorrentButtons`): before each torrent's link a button that sends
// it to Transmission, and after it a line that says how the sending goes.
// The page only asks: the background script downloads the torrent and talks
// to Transmission.
import { h } from "@/page/h";
import { TORRENTS_PAGE } from "../site";
import { MOST_HEADING } from "../torrent";
import { createSendings, type Send, torrentLine } from "./sending";

/** A gallery, as its addresses name it. */
export type GalleryId = { gid: string; token: string };

/** A torrent of the page. */
export type PageTorrent = {
  /** Its link, in the document it was read from. */
  link: HTMLAnchorElement;
  /**
   * Where it is: what the link's `onclick` goes to, which the site gives a
   * signed-in account, else its `href`, as the script reads it. The
   * `onclick`'s has the account's own key: it is only ever asked for, and
   * never shown or said.
   */
  url: string;
  name: string;
  /** What the site says of it, as it writes it; nothing where it does not say. */
  posted: string;
  size: string;
  seeds: string;
  peers: string;
  /** Whether it is of an older version of the gallery: it stands after "Outdated Torrents:". */
  outdated: boolean;
};

/** What the page lists: its heading, the gallery's title, and the torrents in its order. */
export type TorrentsRead = { heading: string; torrents: PageTorrent[] };

/** Read `page`, a gallery's torrents page; null where it is another page, as a login or an error. */
export function readTorrents(page: Document): TorrentsRead | null {
  const info = page.querySelector("#torrentinfo");
  const heading = info?.querySelector("h1");
  if (!info || !heading) return null;
  const torrents: PageTorrent[] = [];
  let outdated = false;
  for (const part of info.querySelectorAll<HTMLElement>("p, form")) {
    if (part.matches("p")) {
      outdated ||= /^\s*Outdated Torrents/i.test(part.textContent);
      continue;
    }
    for (const link of part.querySelectorAll<HTMLAnchorElement>(
      'a[href*=".torrent"]',
    )) {
      const onclick = /document\.location\s*=\s*'([^']+)'/.exec(
        link.getAttribute("onclick") ?? "",
      );
      torrents.push({
        link,
        url: onclick?.[1] ?? link.href,
        name: link.textContent.trim(),
        posted: saidOf(part, "Posted:"),
        size: saidOf(part, "Size:"),
        seeds: saidOf(part, "Seeds:"),
        peers: saidOf(part, "Peers:"),
        outdated,
      });
    }
  }
  return {
    heading: heading.textContent.trim().slice(0, MOST_HEADING),
    torrents,
  };
}

/** What a torrent's form says after `label`, as "348.9 MiB" after "Size:". */
function saidOf(form: HTMLElement, label: string): string {
  for (const cell of form.querySelectorAll("td")) {
    const text = cell.textContent.trim();
    if (text.startsWith(label)) return text.slice(label.length).trim();
  }
  return "";
}

/** The gallery that an address of a torrents page names. */
export function galleryOf(address: string): GalleryId | null {
  const { pathname, searchParams } = new URL(address, location.href);
  const gid = searchParams.get("gid");
  const token = searchParams.get("t");
  return pathname === TORRENTS_PAGE && gid && token ? { gid, token } : null;
}

/** The address of a gallery's torrents page, on the site one is on. */
export const torrentsPageOf = ({ gid, token }: GalleryId): string =>
  `${location.origin}${TORRENTS_PAGE}?${new URLSearchParams({ gid, t: token })}`;

/** How long the site may take to answer, in ms. */
const ANSWER_TIME = 30_000;

/**
 * Ask the site for a gallery's torrents page, as its own window does, and
 * read it. The answer is parsed only to be read (`DOMParser`, which runs
 * none of it): nothing of it goes into the page but text. It rejects with
 * why it could not be read, in words.
 */
export async function askTorrents(gallery: GalleryId): Promise<TorrentsRead> {
  const failed = (why: string) =>
    new Error(`The gallery's torrents could not be read: ${why}`);
  let status: number;
  let text: string;
  try {
    const response = await fetch(torrentsPageOf(gallery), {
      credentials: "same-origin",
      signal: AbortSignal.timeout(ANSWER_TIME),
    });
    status = response.status;
    text = await response.text();
  } catch {
    throw failed("the site did not answer.");
  }
  if (status !== 200) throw failed(`the site answered with an error (HTTP ${status}).`);
  const read = readTorrents(new DOMParser().parseFromString(text, "text/html"));
  if (!read) throw failed("the site answered with another page.");
  return read;
}

/**
 * A button and a line for each torrent of the page. The gallery is the
 * page's address's (`gid`, `t`): without it, there are none.
 */
export function installTorrentButtons(send?: Send): void {
  const gallery = galleryOf(location.href);
  const read = readTorrents(document);
  if (!gallery || !read) return;
  const sendings = createSendings();
  for (const { link, url, name } of read.torrents) {
    const button = h("input", {
      type: "button",
      class: "nexh-tr-btn",
      title: "Send to Transmission",
      "aria-label": `Send ${name} to Transmission`,
    });
    // Its words are its value, the script's arrow down to a line.
    button.setAttribute("value", "⤓");
    const ask = { url, ...gallery, heading: read.heading };
    link.before(button);
    link.after(torrentLine(button, ask, sendings, send).line);
  }
}
