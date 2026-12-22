// The tool in X's pages, which its content script starts: the share button
// in each post's bar. What the settings say is read before anything is
// drawn, and a change of them, made on the options page, counts at once.
import * as settings from "../settings";
import { SETTING_NAMES } from "../settings";
import { installShareButtons, type ShareButtons } from "./share-button";

export async function start(): Promise<ShareButtons> {
  const kept = await settings.getAll();
  document.documentElement.classList.add("tnx-ui");
  const buttons = installShareButtons({ kept });
  for (const name of SETTING_NAMES) {
    settings.watch(name, (value) => {
      Object.assign(kept, { [name]: value });
      buttons.refresh();
    });
  }
  return buttons;
}
