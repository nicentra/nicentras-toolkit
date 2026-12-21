// The buttons of a gallery's torrents page, as the user script draws them
// (`installTorrentButtons`): before each torrent's link a button that sends
// it to Transmission, and after it a line that says how the sending goes.
// The page only asks: the background script downloads the torrent and talks
// to Transmission, and the line says each step it hears, then what came of
// it or what stood in the way.
import { h } from "@/page/h";
import { askSendTorrent } from "../messages";
import { MOST_HEADING, type TorrentAsk } from "../torrent";

/** How a sending is asked for: `askSendTorrent` of the messages, which a test puts a stand-in in place of. */
export type Send = (
  ask: TorrentAsk,
  onStep: (words: string) => void,
) => Promise<string>;

/**
 * A button and a line for each torrent of the page. The gallery is the
 * page's address's (`gid`, `t`): without it, there are none. A torrent's
 * address is the one its link's `onclick` goes to, which the site gives a
 * signed-in account, else its `href`, as the script reads it.
 */
export function installTorrentButtons(send: Send = askSendTorrent): void {
  const params = new URLSearchParams(location.search);
  const gid = params.get("gid");
  const token = params.get("t");
  if (!gid || !token) return;
  const heading = (document.querySelector("#torrentinfo h1")?.textContent ?? "")
    .trim()
    .slice(0, MOST_HEADING);

  for (const link of document.querySelectorAll<HTMLAnchorElement>(
    '#torrentinfo form a[href*=".torrent"]',
  )) {
    const onclick = /document\.location\s*=\s*'([^']+)'/.exec(
      link.getAttribute("onclick") ?? "",
    );
    const url = onclick?.[1] ?? link.href;
    const name = (link.textContent ?? "").trim();

    const status = h("div", { class: "nexh-tr-status", role: "status" });
    const say = (words: string, failed = false) => {
      status.textContent = words;
      status.classList.toggle("error", failed);
    };
    const button = h("input", {
      type: "button",
      class: "nexh-tr-btn",
      title: "Send to Transmission",
      "aria-label": `Send ${name} to Transmission`,
      on: {
        click: () => {
          button.disabled = true;
          send({ url, gid, token, heading }, (step) => say(step))
            .then(
              (done) => say(done),
              (error: unknown) =>
                say(error instanceof Error ? error.message : String(error), true),
            )
            .finally(() => {
              button.disabled = false;
            });
        },
      },
    });
    // Its words are its value, the script's arrow down to a line.
    button.setAttribute("value", "⤓");

    link.before(button);
    link.after(status);
  }
}
