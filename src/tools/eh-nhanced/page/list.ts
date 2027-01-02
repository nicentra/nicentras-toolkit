// The search's list, in each of its five views, and every list of the site's
// like it: beside the site's arrow of a gallery's torrents, a button that
// sends the gallery's torrent to the owner's torrent application. The
// gallery's torrents are asked for on a click, and never before. Where there is one and no other, it
// is sent; where there is a choice, an outdated one among them, or nothing but
// an outdated one, the pop-up opens.
//
// The row says each step, and what came of it, in a place that is there in
// every view and takes no room, so that nothing moves: after the words of a
// row's title and tags, and over the foot of the picture where a gallery is
// drawn with a large one.
import { sendButton } from "./parts";
import { openPicker } from "./picker";
import { allSaid, createSendings, messageOf, type Send, sendAs } from "./sending";
import { askTorrents, type GalleryId, galleryOf, type TorrentsRead } from "./torrents";

/** What the reading of a gallery's torrents says, beside what each torrent's sending says. */
const READING = "reading";

/** Give each gallery of the list with a torrent its button; false where the page has no list. */
export function installListButtons(send?: Send): boolean {
  const list = document.querySelector(".itg");
  if (!list) return false;
  // A gallery without a torrent has the arrow in grey, and no link.
  for (const arrow of list.querySelectorAll<HTMLAnchorElement>(
    '.gldown a[href*="gallerytorrents.php"]',
  )) {
    const gallery = galleryOf(arrow.href);
    const row = arrow.closest<HTMLElement>(".gl1t, tr");
    if (gallery && row) installButton(arrow, row, gallery, send);
  }
  return true;
}

function installButton(
  arrow: HTMLAnchorElement,
  row: HTMLElement,
  gallery: GalleryId,
  send?: Send,
): void {
  const sendings = createSendings();
  const title = row.querySelector(".glink")?.textContent.trim() ?? "";
  const button = sendButton(title);
  arrow.after(button);

  const picture = row.querySelector<HTMLElement>(".gl3t, .gl1e > div");
  const names = row.querySelector<HTMLElement>("td.glname");
  const place = picture ?? names;
  if (place) {
    const said = allSaid(
      sendings,
      `nexh-row-status ${picture ? "over-picture" : "after-names"}`,
      () => {
        // Cut off where it is longer than its room: whole as its tip.
        said.title = said.textContent;
        said.style.background = groundOf(picture ? row : place);
        if (!picture) placeAfterNames(said, place);
      },
    );
    place.append(said);
  }

  button.addEventListener("click", () => {
    if (button.getAttribute("aria-disabled") === "true") return;
    button.setAttribute("aria-disabled", "true");
    sendings.forgetEnded();
    sendings.say(READING, { words: "Reading the torrents…" });
    askTorrents(gallery)
      .then(
        async (read) => {
          sendings.say(READING, null);
          const only = onlyOne(read);
          if (only)
            await sendAs(
              sendings,
              { url: only.url, ...gallery, heading: read.heading },
              send,
            );
          else openPicker({ gallery, torrents: Promise.resolve(read), sendings, send });
        },
        (error: unknown) =>
          sendings.say(READING, { words: messageOf(error), end: "error" }),
      )
      .finally(() => button.setAttribute("aria-disabled", "false"));
  });
}

/**
 * The gallery's one torrent, where there is nothing to choose: an outdated one
 * beside it is a choice too, and one that is outdated itself is asked about.
 */
function onlyOne({ torrents }: TorrentsRead) {
  const [torrent, ...others] = torrents;
  return torrent && !torrent.outdated && !others.length ? torrent : undefined;
}

/** What a row's words keep free before them, in pixels, and at the end of their cell. */
const GAP = 16;
const END = 4;

/**
 * Put `said` right after the last words of a row's title and tags, on their
 * line. Where too little is free there, it stands at the end of that line,
 * over the last of them, as long as it says something.
 */
function placeAfterNames(said: HTMLElement, names: HTMLElement): void {
  const link = names.querySelector("a");
  if (!link) return;
  const words = document.createRange();
  words.selectNodeContents(link);
  const last = [...words.getClientRects()].at(-1);
  if (!last) return;
  const cell = names.getBoundingClientRect();
  // As wide as its words, up to the cell.
  said.style.left = "0";
  const wide = Math.ceil(said.getBoundingClientRect().width);
  const room = cell.width - END;
  const left = Math.max(0, Math.min(last.right - cell.left + GAP, room - wide));
  said.style.left = `${left}px`;
  said.style.top = `${(last.top + last.bottom) / 2 - cell.top}px`;
}

/**
 * What `element` stands on, as a background of its own: its ground, and where
 * that lets through what is under it, those around it below it.
 */
function groundOf(element: Element): string {
  const through: string[] = [];
  for (let at: Element | null = element; at; at = at.parentElement) {
    const { backgroundColor } = getComputedStyle(at);
    const alpha = /^rgba\(.*,\s*([\d.]+)\)$/.exec(backgroundColor)?.[1];
    if (!backgroundColor || backgroundColor === "transparent" || Number(alpha) === 0)
      continue;
    if (alpha === undefined) return [...through, backgroundColor].join(", ");
    through.push(`linear-gradient(${backgroundColor}, ${backgroundColor})`);
  }
  return [...through, "Canvas"].join(", ");
}
