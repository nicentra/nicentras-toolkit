// What the page does when the extension's background script asks it to
// share a post (`messages.ts`): it waits for the post, the one whose own
// link names the id asked, then runs the share button's steps on it, or the
// undo, with the follow as the settings say. Signed out, it says so and
// does nothing; where X shows another post, or none in time, it says that.
import { browser } from "wxt/browser";
import { fromBackground, isShareAsk, type ShareAnswer } from "../messages";
import type { Settings } from "../settings";
import { share, TIMES, type Times, undo } from "./steps";
import { isSignedOut, ownStatus, postsIn } from "./x";

/** How long X may take to show the post, in ms: X draws a post's page after it loads. */
export const SHOWN_TIME = 20_000;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The post of `id` once X shows it, or `"signedOut"`, or null once `ms` are up. */
async function postOf(id: string, ms: number, every: number) {
  const end = Date.now() + ms;
  for (;;) {
    if (isSignedOut(document)) return "signedOut" as const;
    const post = postsIn(document).find((article) => ownStatus(article)?.id === id);
    if (post) return post;
    if (Date.now() >= end) return null;
    await pause(every);
  }
}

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
      const post = await postOf(message.id, shownTime, Math.max(times.look, 100));
      if (post === "signedOut") {
        return message.ask === "undo"
          ? { undone: { signedOut: true } }
          : { shared: { signedOut: true } };
      }
      if (!post) return { notShown: true };
      return message.ask === "undo"
        ? { undone: await undo(post, times) }
        : { shared: await share(post, { follows: kept.follow }, times) };
    };
    return answered();
  };
  browser.runtime.onMessage.addListener(heard);
  return () => browser.runtime.onMessage.removeListener(heard);
}
