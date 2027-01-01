// A gallery's page: a click on its "Torrent Download (n)" opens the pop-up
// of its torrents in the page, in place of the site's window, and a line
// under the gallery's links says how what was sent there goes.
import { isPlainClick, openPicker } from "./picker";
import { allSaid, createSendings, type Send } from "./sending";
import { askTorrents, galleryOf } from "./torrents";

/** Take over the link of the gallery's torrents; false where the page has none. */
export function installGalleryLink(send?: Send): boolean {
  // Its address is in its `onclick` alone: `return popUp('…',610,590)`.
  const links = document.querySelector("#gd5");
  const link = links?.querySelector<HTMLAnchorElement>(
    'a[onclick*="gallerytorrents.php"]',
  );
  const [, address] =
    /popUp\('([^']+)'/.exec(link?.getAttribute("onclick") ?? "") ?? [];
  const gallery = address ? galleryOf(address) : null;
  if (!links || !link || !gallery) return false;

  const sendings = createSendings();
  links.append(allSaid(sendings, "nexh-gallery-status"));

  // Before the click reaches the link, whose own `onclick` opens the window.
  links.addEventListener(
    "click",
    (event) => {
      if (!(event instanceof MouseEvent) || !isPlainClick(event)) return;
      if (!(event.target instanceof Node) || !link.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      openPicker({ gallery, torrents: askTorrents(gallery), sendings, send });
    },
    { capture: true },
  );
  return true;
}
