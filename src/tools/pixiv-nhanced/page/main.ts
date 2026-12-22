// The tool in pixiv's pages, which its content script starts: the share
// button on an artwork's page, and the share another tool asks for, from
// the background script. What the settings say is read before anything is
// drawn, and a change of them, made on the options page, counts at once.
import * as settings from "../settings";
import { SETTING_NAMES } from "../settings";
import { listenToBackground } from "./asked";
import { installShareButton, type ShareButton } from "./share-button";

export async function start(): Promise<ShareButton> {
  const kept = await settings.getAll();
  document.documentElement.classList.add("pnx-ui");
  const button = installShareButton({ kept });
  // Another tool's share of a work on pixiv, in a tab the extension opened (#80).
  listenToBackground({ kept });
  for (const name of SETTING_NAMES) {
    settings.watch(name, (value) => {
      Object.assign(kept, { [name]: value });
      button.refresh();
    });
  }
  return button;
}
