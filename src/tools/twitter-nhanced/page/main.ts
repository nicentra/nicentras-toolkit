// The tool in X's pages, which its content script starts: the share button
// in each post's bar, the share another tool asks for, from the background
// script, and the record of the posts seen liked or retweeted (#81). What
// the settings say is read before anything is drawn, and a change of them,
// made on the options page, counts at once.
import { browser } from "wxt/browser";
import { createRecorder } from "../seen";
import * as settings from "../settings";
import { SETTING_NAMES } from "../settings";
import { listenToBackground } from "./asked";
import { listenForSearch } from "./post-at";
import { installShareButtons, type ShareButtons } from "./share-button";

export async function start({
  privateWindow = browser.extension.inIncognitoContext,
}: {
  /** Whether the page is in a private window, whose posts are not remembered. */
  privateWindow?: boolean;
} = {}): Promise<ShareButtons> {
  const kept = await settings.getAll();
  document.documentElement.classList.add("tnx-ui");
  // A private window keeps nothing once it is closed: the record would.
  const recorder = privateWindow ? undefined : createRecorder();
  const buttons = installShareButtons({ kept, recorder });
  // Another tool's share of a post on X, in a tab the extension opened (#76).
  listenToBackground({ kept, recorder });
  // The right-click menu's search of a picture's post on Danbooru (#100).
  listenForSearch();
  // What is noted and not written yet, before the page is left or put away.
  if (recorder) {
    const flush = () => void recorder.flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush();
    });
  }
  for (const name of SETTING_NAMES) {
    settings.watch(name, (value) => {
      Object.assign(kept, { [name]: value });
      buttons.refresh();
    });
  }
  return buttons;
}
