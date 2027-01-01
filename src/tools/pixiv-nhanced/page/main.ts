// The tool in pixiv's pages, which its content script starts: the share
// button on an artwork's page, the preview over the pages that list works
// (#95), where the owner left off in the feed of followed artists (#108), and
// the share another tool asks for, from the background script. What
// the settings say is read before anything is drawn, and a change of them,
// made on the options page, counts at once.
import { browser } from "wxt/browser";
import * as settings from "../settings";
import { SETTING_NAMES } from "../settings";
import { listenToBackground } from "./asked";
import { installFeed } from "./feed/feed";
import { startPreview } from "./preview/preview";
import { installShareButton, type ShareButton } from "./share-button";

export async function start({
  signal,
  privateWindow = browser.extension.inIncognitoContext,
}: {
  /** Takes the preview's listeners on the page away once it is aborted: a test's. */
  signal?: AbortSignal;
  /** Whether the page is in a private window, of whose feed nothing is kept. */
  privateWindow?: boolean;
} = {}): Promise<ShareButton> {
  const kept = await settings.getAll();
  document.documentElement.classList.add("pnx-ui");
  const button = installShareButton({ kept });
  const feed = installFeed({
    kept,
    covered: () => preview.lightbox.isOpen,
    privateWindow,
    signal,
  });
  const preview = startPreview({
    kept,
    onWork: (id, from) => void feed.showed(id, from).catch(() => undefined),
    onClosed: () => feed.uncovered(),
    signal,
  });
  feed.refresh();
  // Another tool's share of a work on pixiv, in a tab the extension opened (#80).
  listenToBackground({ kept });
  for (const name of SETTING_NAMES) {
    settings.watch(name, (value) => {
      Object.assign(kept, { [name]: value });
      button.refresh();
      preview.refresh();
      feed.refresh();
    });
  }
  return button;
}
