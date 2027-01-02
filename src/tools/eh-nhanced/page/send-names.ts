// What the buttons that send a torrent are called: after what each sends and
// the application it goes to, which the owner may change on the options page
// while the page is open.
import * as settings from "../settings";
import { TORRENT_APPS, type TorrentApp } from "../torrent-apps";

/** The application chosen, as the page knows it. */
let app: TorrentApp = settings.DEFAULTS.torrentApp;

/** What a button sends, which it has with it, so that it can be named anew. */
const SENDS = "data-nexh-sends";

/** Name `button`, which sends `what`, after the application chosen. */
export function nameSend(button: HTMLElement, what: string): void {
  const name = TORRENT_APPS[app];
  button.setAttribute(SENDS, what);
  button.title = `Send to ${name}`;
  button.setAttribute("aria-label", `Send ${what} to ${name}`);
}

/**
 * Know the application chosen from here on: once this is through, a button is
 * named after it, and those on the page are named anew as it changes.
 */
export async function followTorrentApp(): Promise<void> {
  const know = (now: TorrentApp) => {
    app = now;
    for (const button of document.querySelectorAll<HTMLElement>(`[${SENDS}]`))
      nameSend(button, button.getAttribute(SENDS) ?? "");
  };
  settings.watch("torrentApp", know);
  // A name is no reason for a page without its buttons.
  await settings.get("torrentApp").then(know, () => undefined);
}
