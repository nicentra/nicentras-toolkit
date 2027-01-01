// What the page does when the extension's background script asks it to
// share a work (`messages.ts`): it waits for the work's page, the one whose
// address names the id asked, then runs the share button's steps on it, or
// the undo, with the follow as the settings say; or the follow alone, where
// that is what was asked (#95). Signed out, the steps say
// so and do nothing; where pixiv shows another page, or none in time, it
// says that.
import { browser } from "wxt/browser";
import { until } from "@/page/until";
import { fromBackground, isShareAsk, type ShareAnswer } from "../messages";
import type { Settings } from "../settings";
import { pageData, shownWork } from "./pixiv";
import { share, TIMES, type Times, undo } from "./steps";

/** How long pixiv may take to show the work, in ms: it draws a page after it loads. */
export const SHOWN_TIME = 20_000;

/** Whether the page is the work `id`'s once pixiv shows it there, within `ms`. */
const shown = async (id: string, ms: number): Promise<boolean> =>
  !!(await until(
    () => shownWork(document.location) === id && !!pageData(document),
    ms,
  ));

/** Answer the background script's asks, with the settings as they are now (`kept`). */
export function listenToBackground({
  kept,
  times = TIMES,
  shownTime = SHOWN_TIME,
}: {
  kept: Settings;
  times?: Times;
  shownTime?: number;
}): () => void {
  const heard = (message: unknown, sender: Parameters<typeof fromBackground>[0]) => {
    if (!isShareAsk(message) || !fromBackground(sender)) return undefined;
    const answered = async (): Promise<ShareAnswer> => {
      if (!(await shown(message.id, shownTime))) return { notShown: true };
      if (message.ask === "undo")
        return { undone: await undo(document, message.id, times) };
      const wanted =
        message.ask === "follow"
          ? { follows: true, bookmarks: false }
          : { follows: kept.follow };
      return { shared: await share(document, message.id, wanted, times) };
    };
    return answered();
  };
  browser.runtime.onMessage.addListener(heard);
  return () => browser.runtime.onMessage.removeListener(heard);
}
