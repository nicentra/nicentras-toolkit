// What Pixiv nHanced does on pixiv from the background script: for another
// tool (#80, #81), as Danbooru nHanced's preview asks it for a post whose
// source is a work on pixiv; and for its own preview (#95).
//
// - `shareOnPixiv` shares a work on pixiv, or takes its share back, by the
//   share button's steps, on the work's page. The share goes by Pixiv
//   nHanced's settings (`follow`); the link the other tool copies, by its
//   `linkHost`. The work's page is opened in the background script's hidden
//   tab (`inHiddenTab`), which is in Firefox's default cookie store, whose
//   pixiv the owner is signed in to. The tool's part in the page is asked by
//   `tabs.sendMessage` once Firefox says the tab is loading the work's page,
//   for a bounded time. Where the owner took the extension's leave to run on
//   pixiv back (in about:addons), no tab is opened.
// - `followOnPixiv` follows a work's artist in the same way, and does nothing
//   else there: a list's page has no Follow button to click.
// - `isBookmarked` asks pixiv whether a work is bookmarked, with the default
//   store's cookies, as pixiv's own code asks it
//   (`GET /ajax/illust/<id>/bookmarkData`), which answers an error signed out
//   (seen) and the work's `bookmarkData` signed in (pixiv's code), so that
//   signed out is told from not bookmarked, which `/ajax/illust/<id>` does
//   not tell. It answers a boolean, or null where it could not tell: nothing
//   of pixiv's answer goes on.
import { browser } from "wxt/browser";
import { inHiddenTab, type Turn } from "@/background/hidden-tab";
import { isWorkId, workOfPath } from "./link";
import { type Asked, isShareAnswer, type ShareAnswer, shareAsk } from "./messages";
import { SITE, SITE_ORIGINS } from "./site";

/**
 * How long the page may take, in ms: to begin loading, then to come
 * (`come` each), looked for every `every`, and to answer once it is there
 * (`answer`): pixiv to show the work, and two steps of 10 seconds at most.
 * Once it did something, the tab stays on the page a while longer before it
 * moves on or closes (`settle`): pixiv's page sends the follow as its button
 * turns, and a page left at once could cut it off.
 */
export type OnPixivTimes = {
  come: number;
  answer: number;
  every: number;
  settle: number;
};

export const ON_PIXIV_TIMES: OnPixivTimes = {
  come: 30_000,
  answer: 60_000,
  every: 500,
  settle: 3_000,
};

/**
 * What came of it: the page's answer, or that the page did not answer in
 * time, or that Firefox does not let the extension into pixiv (`noLeave`),
 * which the owner took back in about:addons: the tab would show a page the
 * tool has no part in.
 */
export type OnPixiv = ShareAnswer | { slow: true } | { noLeave: true };

/** Whether the page did anything: a step done now. */
function didSomething(answer: OnPixiv): boolean {
  if ("shared" in answer && "bookmark" in answer.shared)
    return answer.shared.bookmark === "done" || answer.shared.follow === "done";
  if ("undone" in answer && "bookmark" in answer.undone)
    return answer.undone.bookmark === "done";
  return false;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Whether `url` is the work `id`'s page on pixiv: `/artworks/<id>`, under a language too. */
export function isWorkPage(url: string, id: string): boolean {
  try {
    const { origin, pathname } = new URL(url);
    return origin === SITE && workOfPath(pathname) === id;
  } catch {
    return false;
  }
}

/** How long it may take, and what is told of its turn in the hidden tab. */
type Options = { times?: OnPixivTimes } & Turn;

/** Share the work `id` on pixiv, or take its share back (`undo`). */
export const shareOnPixiv = (id: string, undo: boolean, options?: Options) =>
  onWorkPage(id, undo ? "undo" : "share", options);

/** Follow the artist of the work `id` on pixiv, and do nothing else. */
export const followOnPixiv = (id: string, options?: Options) =>
  onWorkPage(id, "follow", options);

/** Ask the work's page, in the hidden tab, to do `ask`. */
async function onWorkPage(
  id: string,
  ask: Asked,
  { times = ON_PIXIV_TIMES, ...turn }: Options = {},
): Promise<OnPixiv> {
  if (!(await browser.permissions.contains({ origins: SITE_ORIGINS })))
    return { noLeave: true };
  const end = await inHiddenTab(
    `${SITE}/artworks/${id}`,
    (tabId) => askPage(tabId, id, ask, times),
    {
      ...turn,
      arrived: (url) => isWorkPage(url, id),
      come: times.come,
      settle: (answer) => (didSomething(answer) ? times.settle : 0),
      // A page that did not answer may still be loading.
      keeps: (answer) => !("slow" in answer),
    },
  );
  return "value" in end ? end.value : { slow: true };
}

/**
 * Ask the page until it answers: Firefox refuses the message while no
 * content script of the extension is in the tab yet. Once it is taken, the
 * answer may take `answer` at most.
 */
async function askPage(
  tabId: number,
  id: string,
  ask: Asked,
  times: OnPixivTimes,
): Promise<OnPixiv> {
  const end = Date.now() + times.come;
  for (;;) {
    const heard = await Promise.race([
      browser.tabs.sendMessage(tabId, shareAsk(id, ask)).then(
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

/** How long pixiv may take to say whether a work is bookmarked, in ms. */
const ASK_TIME = 15_000;

/**
 * Whether the work `id` is bookmarked on pixiv, as the account signed in in
 * Firefox's default cookie store; null where that could not be told: pixiv
 * signed out, an error, no answer in time, or Firefox does not let the
 * extension into pixiv (the owner took it back in about:addons).
 */
export async function isBookmarked(id: string): Promise<boolean | null> {
  if (!isWorkId(id)) return null;
  try {
    if (!(await browser.permissions.contains({ origins: SITE_ORIGINS }))) return null;
    const response = await fetch(`${SITE}/ajax/illust/${id}/bookmarkData`, {
      credentials: "include",
      cache: "no-cache",
      redirect: "error",
      signal: AbortSignal.timeout(ASK_TIME),
    });
    if (!response.ok) return null;
    const answer = (await response.json()) as {
      error?: unknown;
      body?: { bookmarkData?: unknown };
    };
    if (answer.error !== false || typeof answer.body !== "object" || !answer.body)
      return null;
    const { bookmarkData } = answer.body;
    if (bookmarkData === null) return false;
    return typeof bookmarkData === "object" && "id" in bookmarkData ? true : null;
  } catch {
    return null;
  }
}
