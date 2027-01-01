// What the page does when the extension's background script asks it to
// share a post (`messages.ts`): it waits for the post, the one whose own
// link names the id asked, then runs the share button's steps on it, or the
// undo, with the follow as the settings say. Signed out, it says so and
// does nothing; where X shows another post, or none in time, it says that.
//
// Each step is told to the background script as it begins, and written down
// (#81, `record.ts`) as it is done, so that the marks of the preview that
// asked light one after the other; and the last before the page answers, so
// that the background script, which then may move on from the page, finds the
// record up to date.
//
// Asked to `go` to a post, it goes there without a load (#99): the address is
// put in, and X's client told of it as by the browser's Back (`popstate`). That
// is how its client has long followed its history, not tried on it here. The
// post is there once X shows one whose own link names the id: the address
// says nothing of what is shown.
import { browser } from "wxt/browser";
import { until } from "@/page/until";
import { fromBackground, isShareAsk, type ShareAnswer, stepSaid } from "../messages";
import type { Recorder } from "../seen";
import type { Settings } from "../settings";
import { noteBar } from "./record";
import { type Requests, watchRequests } from "./requests";
import { share, type Step, TIMES, type Times, undo } from "./steps";
import { isSignedOut, ownStatus, postsIn } from "./x";

/** How long X may take to show the post, in ms: X draws a post's page after it loads. */
export const SHOWN_TIME = 20_000;

/** The post of `id`, where X shows it now. */
const shownPost = (id: string) =>
  postsIn(document).find((article) => ownStatus(article)?.id === id);

/** The post of `id` once X shows it, or `"signedOut"`, or null once `ms` are up. */
const postOf = (id: string, ms: number) =>
  until(() => (isSignedOut(document) ? ("signedOut" as const) : shownPost(id)), ms);

/** Go to the post of `id` without a load: whether X shows it then, within `ms`. */
async function goTo(id: string, ms: number): Promise<boolean> {
  if (isSignedOut(document)) return false;
  if (shownPost(id)) return true;
  history.pushState(null, "", `/i/status/${id}`);
  window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
  return !!(await until(() => shownPost(id), ms));
}

/** Answer the background script's asks, with the settings as they are now (`kept`). */
export function listenToBackground({
  kept,
  times = TIMES,
  shownTime = SHOWN_TIME,
  recorder,
}: {
  kept: Settings;
  times?: Times;
  shownTime?: number;
  /** What writes down each post's bar (#81). */
  recorder?: Recorder;
}): () => void {
  /** Once X has answered what the last steps asked of it. */
  let settled: Promise<void> = Promise.resolve();
  const heard = (message: unknown, sender: Parameters<typeof fromBackground>[0]) => {
    if (!isShareAsk(message) || !fromBackground(sender)) return undefined;
    if (message.ask === "go") return goTo(message.id, shownTime);
    if (message.ask === "settled") return settled.then(() => true);
    const answered = async (): Promise<ShareAnswer> => {
      const post = await postOf(message.id, shownTime);
      if (post === "signedOut") {
        return message.ask === "undo"
          ? { undone: { signedOut: true } }
          : { shared: { signedOut: true } };
      }
      if (!post) return { notShown: true };
      const requests: Requests = watchRequests();
      const did: Step[] = [];
      const begins = (step: Step) =>
        void browser.runtime.sendMessage(stepSaid(step)).catch(() => undefined);
      const write = async () => {
        if (!recorder) return;
        noteBar(recorder, post);
        await recorder.flush();
      };
      const done = (step: Step) => {
        did.push(step);
        void write();
      };
      const answer: ShareAnswer =
        message.ask === "undo"
          ? { undone: await undo(post, times, begins, done) }
          : {
              shared: await share(post, { follows: kept.follow, begins, done }, times),
            };
      settled = requests.answered(did).finally(() => requests.stop());
      await write();
      return answer;
    };
    return answered();
  };
  browser.runtime.onMessage.addListener(heard);
  return () => browser.runtime.onMessage.removeListener(heard);
}
