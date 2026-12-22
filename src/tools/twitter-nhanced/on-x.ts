// What Twitter nHanced does for another tool, from the background script:
// share a post on X, or take its share back, by the share button's steps,
// on the post's page in a tab of its own (#76). Danbooru nHanced's preview
// asks it for a post whose source is on X. The share goes by Twitter
// nHanced's settings (`follow`); the link the other tool copies, by its
// `linkHost`.
//
// The tab is opened in the background (`active: false`), in Firefox's
// default cookie store, whose X the owner is signed in to, at X's own
// address of the post (`/i/status/<id>`). The tool's part in X's page is
// asked by `tabs.sendMessage` once it is there, for a bounded time, and the
// tab is closed again in every case: that tab, and no other.
import { type Browser, browser } from "wxt/browser";
import { isShareAnswer, type ShareAnswer, shareAsk } from "./messages";
import { SITE } from "./site";

/** The default cookie store: no container, no private window. */
const DEFAULT_STORE = "firefox-default";

/**
 * How long the page may take, in ms: to come (`come`), looked for every
 * `every`, and to answer once it is there (`answer`): X to show the post,
 * and three steps of 8 seconds at most, the follow's a few looks more. Once
 * it did something, the tab stays open a while longer (`settle`): X shows a
 * like as its request goes, and a tab closed at once could cut it off.
 */
export type OnXTimes = { come: number; answer: number; every: number; settle: number };

export const ON_X_TIMES: OnXTimes = {
  come: 30_000,
  answer: 60_000,
  every: 500,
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

/** Firefox's properties of a new tab, which the types (Chrome's) lack: its cookie store. */
interface FirefoxCreateProperties extends Browser.tabs.CreateProperties {
  cookieStoreId?: string;
}

/** Share the post `id` on X, or take its share back (`undo`). */
export async function shareOnX(
  id: string,
  undo: boolean,
  times: OnXTimes = ON_X_TIMES,
): Promise<OnX> {
  const properties: FirefoxCreateProperties = {
    url: `${SITE}/i/status/${id}`,
    active: false,
    cookieStoreId: DEFAULT_STORE,
  };
  const tabId = (await browser.tabs.create(properties)).id;
  if (tabId === undefined) return { slow: true };
  try {
    const answer = await askPage(tabId, id, undo, times);
    if (didSomething(answer)) await pause(times.settle);
    return answer;
  } finally {
    // Gone already where the owner closed it: no error.
    await browser.tabs.remove(tabId).catch(() => undefined);
  }
}

/**
 * Ask the page until it answers: Firefox refuses the message while no
 * content script of the extension is in the tab yet. Once it is taken, the
 * answer may take `answer` at most.
 */
async function askPage(
  tabId: number,
  id: string,
  undo: boolean,
  times: OnXTimes,
): Promise<OnX> {
  const end = Date.now() + times.come;
  for (;;) {
    const heard = await Promise.race([
      browser.tabs.sendMessage(tabId, shareAsk(id, undo)).then(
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
