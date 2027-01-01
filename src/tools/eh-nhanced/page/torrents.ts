// The buttons of a gallery's torrents page, as the user script draws them
// (`installTorrentButtons`): before each torrent's link a button that sends
// it to Transmission, and after it a line that says how the sending goes.
// The page only asks: the background script downloads the torrent and talks
// to Transmission, and the line says each step it hears, then what came of
// it or what stood in the way.
import { h } from "@/page/h";
import { askSendTorrent } from "../messages";
import {
  isGid,
  isToken,
  isTorrentAddress,
  MOST_HEADING,
  type TorrentAsk,
} from "../torrent";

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
    /** Say a step under way, or how it ended: `done`, or an `error`. */
    const say = (words: string, end?: "done" | "error") => {
      status.textContent = words;
      status.classList.toggle("done", end === "done");
      status.classList.toggle("error", end === "error");
    };
    const button = h("input", {
      type: "button",
      class: "nexh-tr-btn",
      title: "Send to Transmission",
      "aria-label": `Send ${name} to Transmission`,
      on: {
        click: () => {
          const refused = refusalOf(url, gid, token);
          if (refused) {
            say(refused, "error");
            return;
          }
          button.disabled = true;
          send({ url, gid, token, heading }, (step) => say(step))
            .then(
              (done) => say(done, "done"),
              (error: unknown) =>
                say(error instanceof Error ? error.message : String(error), "error"),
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

/**
 * Why a torrent is not asked for, where the background script's listener
 * would refuse the message: it takes only an address of the tracker's form
 * (`isTorrentAddress`), and would close the port without a word. Whether the
 * torrent is the gallery's, the background script finds out and says. The link a signed-in account is given has not been seen (#48): where it
 * has another form, the line says where it goes, so that it can be told.
 */
export function refusalOf(url: string, gid: string, token: string): string | null {
  if (!isGid(gid) || !isToken(token))
    return "Not sent: the page's address does not name a gallery as the site writes one.";
  if (isTorrentAddress(url)) return null;
  let goes: string;
  try {
    // Its host and the first step of its path, and nothing of the rest,
    // which may hold the account's own key.
    const { host, pathname, search } = new URL(url);
    const [first = "", ...rest] = pathname.split("/").filter(Boolean);
    goes = `${host}/${first}${rest.length ? "/…" : ""}${search ? "?…" : ""}`;
  } catch {
    goes = "an address that could not be read";
  }
  return `Not sent: the extension sends only a torrent of ehtracker.org/get/, and this link goes to ${goes}.`;
}
