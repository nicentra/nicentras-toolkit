// The pop-up of a gallery's torrents, over the search's list and over a
// gallery's page: each torrent with what the site says of it and a button
// that sends it to Transmission, the outdated ones last. It is drawn in the
// site's look, as the query builder is.
import { openModal } from "@/page/dialog";
import { h } from "@/page/h";
import { dress, sendButton, siteButton } from "./parts";
import { messageOf, type Send, type Sendings, torrentLine } from "./sending";
import {
  type GalleryId,
  type PageTorrent,
  type TorrentsRead,
  torrentsPageOf,
} from "./torrents";

/** What the pop-up is given. */
export type PickerParts = {
  gallery: GalleryId;
  /** The torrents, read or still asked for. */
  torrents: Promise<TorrentsRead>;
  /** What the gallery's sendings say, which go on once the pop-up is closed. */
  sendings: Sendings;
  send?: Send;
};

/**
 * Open the pop-up, with the focus on the first button that sends. Escape and
 * a click beside it close it, and the browser gives the focus back to what
 * had it.
 */
export function openPicker({ gallery, torrents, sendings, send }: PickerParts): void {
  const title = h("h2", { id: "nexh_torrents_title", text: "Reading the torrents…" });
  const body = h("div", { class: "nexh-torrents", role: "status" });
  const stops: (() => void)[] = [];
  const modal = openModal({
    className: "nexh-dialog",
    label: title.id,
    children: [
      title,
      body,
      h("div", { class: "nexh-footer-btns" }, [
        siteWindowLink(gallery),
        siteButton("Close", () => modal.close()),
      ]),
    ],
    onRequestClose: () => modal.close(),
    onClose: () => {
      for (const stop of stops) stop();
    },
  });
  modal.dialog.id = "nexh_torrents";
  dress(modal.dialog);

  const row = (torrent: PageTorrent, heading: string, most: boolean) => {
    const { url, name, posted, size, seeds, peers } = torrent;
    const button = sendButton(name);
    const { line, stop } = torrentLine(
      button,
      { url, ...gallery, heading },
      sendings,
      send,
    );
    stops.push(stop);
    return h("li", {}, [
      button,
      h("div", { class: "nexh-torrent" }, [
        h("div", { class: "nexh-torrent-name", text: name }),
        posted && h("div", { class: "nexh-hint", text: `Posted ${posted}` }),
        line,
      ]),
      h("div", { class: "nexh-torrent-facts" }, [
        size && h("span", { text: size }),
        seeds && h(most ? "b" : "span", { text: counted(seeds, "seed") }),
        peers && h("span", { text: counted(peers, "peer") }),
      ]),
    ]);
  };

  torrents.then(
    (read) => {
      if (!modal.dialog.open) return;
      const current = read.torrents.filter((torrent) => !torrent.outdated);
      const outdated = read.torrents.filter((torrent) => torrent.outdated);
      title.textContent = titleOf(current.length, outdated.length);
      // Of several, the one most have is the likeliest to come quickly.
      const most = Math.max(...current.map(({ seeds }) => Number(seeds)));
      const list = (of: PageTorrent[], label: string) =>
        h(
          "ul",
          { "aria-label": label },
          of.map((one) =>
            row(
              one,
              read.heading,
              !one.outdated && current.length > 1 && Number(one.seeds) === most,
            ),
          ),
        );
      // Its words were the status; the torrents are none.
      body.removeAttribute("role");
      body.replaceChildren(
        ...(current.length ? [list(current, "Torrents")] : []),
        ...(outdated.length
          ? [
              h("h3", { text: "Outdated torrents" }),
              h("p", {
                class: "nexh-hint",
                text: "Of an older version of the gallery.",
              }),
              list(outdated, "Outdated torrents"),
            ]
          : []),
      );
      body.querySelector<HTMLElement>(".nexh-send")?.focus();
    },
    (error: unknown) => {
      if (!modal.dialog.open) return;
      title.textContent = "Torrents";
      body.replaceChildren(h("p", { class: "nexh-error", text: messageOf(error) }));
    },
  );
}

/** What the pop-up is headed with: how many there are to choose from. */
function titleOf(current: number, outdated: number): string {
  if (current > 1) return `${current} torrents: which one?`;
  if (current) return "1 torrent";
  return outdated ? "Only outdated torrents" : "No torrents";
}

/** "1 seed", "12 seeds". */
const counted = (count: string, word: string) =>
  `${count} ${word}${count === "1" ? "" : "s"}`;

/**
 * A link to the site's own window of the torrents, which has what the
 * pop-up has not: the uploader's comment, and adding a torrent. A click
 * opens it as the site's `popUp` does; one with a key goes as a link's.
 */
function siteWindowLink(gallery: GalleryId): HTMLAnchorElement {
  const href = torrentsPageOf(gallery);
  return h("a", {
    href,
    target: "_blank",
    text: "Open the site's window",
    on: {
      click: (event) => {
        if (!isPlainClick(event)) return;
        event.preventDefault();
        const left = (screen.width - 610) / 2;
        const top = (screen.height - 590) / 2;
        window.open(href, "_blank", `width=610,height=590,left=${left},top=${top}`);
      },
    },
  });
}

/** Whether a click is the main button's alone: any other is the browser's, to open a tab or a window. */
export const isPlainClick = (event: MouseEvent): boolean =>
  event.button === 0 &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey &&
  !event.metaKey;
