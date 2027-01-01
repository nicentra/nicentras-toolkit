// What Twitter nHanced does for another tool, from the background script:
// share a post on Twitter, or take its share back, by the share button's
// steps, on the post's page (#76). Danbooru nHanced's preview asks it for a
// post whose source is on Twitter. The share goes by Twitter nHanced's
// settings (`follow`); the link the other tool copies, by its `linkHost`.
//
// The post's page is opened at Twitter's own address of it
// (`/i/status/<id>`, which Twitter may send on to `/<user>/status/<id>`) in
// the background script's hidden tab (`inHiddenTab`), which is in Firefox's
// default cookie store, whose Twitter the owner is signed in to. The tool's
// part in the page is asked by `tabs.sendMessage` once Firefox says the tab
// is loading the post's page, for a bounded time.
//
// Where the tab is on Twitter still, from a share before, its page goes to the
// post without a load (`go`, #99), as it does when the owner goes back: where
// it does not show the post within a short time, the post's page is loaded.
import { type Browser, browser } from "wxt/browser";
import { inHiddenTab, type Turn } from "@/background/hidden-tab";
import {
  fromXIn,
  isShareAnswer,
  isStepSaid,
  type ShareAnswer,
  shareAsk,
} from "./messages";
import type { Step } from "./page/steps";
import { SITE } from "./site";

/**
 * How long the page may take, in ms: to begin loading, then to come
 * (`come` each), looked for every `every`, and to answer once it is there
 * (`answer`): Twitter to show the post, and three steps of 8 seconds at
 * most, the follow's a few looks more. A page that is there already may take
 * `within` to go to the post. Once it did something, another page is loaded
 * in its place only once Twitter has answered what it asked, or after `settle`:
 * Twitter shows a like as its request goes, and a page left at once could
 * cut it off.
 */
export type OnXTimes = {
  come: number;
  answer: number;
  every: number;
  within: number;
  settle: number;
};

export const ON_X_TIMES: OnXTimes = {
  come: 30_000,
  answer: 60_000,
  every: 25,
  within: 2_500,
  settle: 3_000,
};

/** Whether the page did anything: a step done now. */
function didSomething(answer: OnX): boolean {
  const outcomes =
    "shared" in answer && !answer.shared.signedOut
      ? [answer.shared.like, answer.shared.repost, answer.shared.follow]
      : "undone" in answer && !answer.undone.signedOut
        ? [answer.undone.like, answer.undone.repost]
        : [];
  return outcomes.includes("done");
}

/** What came of it: the page's answer, or that the page did not answer in time. */
export type OnX = ShareAnswer | { slow: true };

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Whether `url` is the post `id`'s page on Twitter: `/i/status/<id>`, or the
 * post's own address, which Twitter sends that on to.
 */
export function isPostPage(url: string, id: string): boolean {
  try {
    const { origin, pathname } = new URL(url);
    const match = /^\/(?:\w{1,15}|i\/web)\/status\/(\d{1,25})\/?$/.exec(pathname);
    return origin === SITE && match?.[1] === id;
  } catch {
    return false;
  }
}

/**
 * Share the post `id` on Twitter, or take its share back (`undo`); `step`
 * hears of each step as Twitter's page begins it.
 */
export async function shareOnX(
  id: string,
  undo: boolean,
  {
    times = ON_X_TIMES,
    step,
    ...turn
  }: { times?: OnXTimes; step?: (step: Step) => void } & Turn = {},
): Promise<OnX> {
  const end = await inHiddenTab<OnX>(
    `${SITE}/i/status/${id}`,
    (tabId) => askPage(tabId, id, undo, { times, step }),
    {
      ...turn,
      arrived: (url) => isPostPage(url, id),
      come: times.come,
      within: (tabId) =>
        Promise.race([
          browser.tabs.sendMessage(tabId, shareAsk(id, "go")).then(
            (answer: unknown) => answer === true,
            () => false,
          ),
          pause(times.within).then(() => false),
        ]),
      settle: (answer, tabId) =>
        didSomething(answer)
          ? Promise.race([
              browser.tabs.sendMessage(tabId, shareAsk(id, "settled")),
              pause(times.settle),
            ])
          : undefined,
      // A page that did not answer may still be loading.
      keeps: (answer) => !("slow" in answer),
    },
  );
  return "value" in end ? end.value : { slow: true };
}

/**
 * Ask the page until it answers: Firefox refuses the message while no
 * content script of the extension is in the tab yet. Once it is taken, the
 * answer may take `answer` at most, and the page says each step meanwhile.
 */
async function askPage(
  tabId: number,
  id: string,
  undo: boolean,
  { times, step }: { times: OnXTimes; step?: (step: Step) => void },
): Promise<OnX> {
  const said = (message: unknown, sender: Browser.runtime.MessageSender) => {
    if (isStepSaid(message) && fromXIn(tabId, sender)) step?.(message.begins);
    return undefined;
  };
  browser.runtime.onMessage.addListener(said);
  try {
    return await untilAnswered(tabId, id, undo, times);
  } finally {
    browser.runtime.onMessage.removeListener(said);
  }
}

async function untilAnswered(
  tabId: number,
  id: string,
  undo: boolean,
  times: OnXTimes,
): Promise<OnX> {
  const end = Date.now() + times.come;
  for (;;) {
    const heard = await Promise.race([
      browser.tabs.sendMessage(tabId, shareAsk(id, undo ? "undo" : "share")).then(
        (answer: unknown) => ({ answer }),
        () => ({ answer: null }),
      ),
      pause(times.answer).then(() => ({ late: true as const })),
    ]);
    if ("late" in heard) return { slow: true };
    if (isShareAnswer(heard.answer)) return heard.answer;
    if (Date.now() >= end) return { slow: true };
    await pause(times.every);
  }
}
