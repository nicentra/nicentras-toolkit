// What another tool's background part may ask of Twitter nHanced's part in
// X's page: to share a post, or to take a share back, by the steps of the
// share button (#76). Danbooru nHanced asks it, through `shareOnX` of
// `on-x.ts`, for a post it opened in a tab of its own. And what goes with that
// (#99): to go to a post's page without a load (`go`), and to say once X has
// answered what the last steps asked of it (`settled`).
//
// The page takes a message only from this extension's background script
// (`fromBackground`), never from a page or another extension, and only of
// this form: the tool, what is asked and the post's id, and no field more.
//
// While it shares a post, the page tells the background script of each step
// as it begins (`stepSaid`), by the step's name alone. The background script
// hears that only of the tab it asked (`isStepSaid`, and `on-x.ts` for the tab).
import { type Browser, browser } from "wxt/browser";
import { isStatusId } from "./link";
import type { Shared, Step, Undone } from "./page/steps";
import { SITE } from "./site";

const TOOL = "twitter-nhanced";

/**
 * Share the post of `id` (`share`), take its share back (`undo`), go to its
 * page without a load (`go`), or say once X has answered what was done to it
 * (`settled`).
 */
export type Asked = "share" | "undo" | "go" | "settled";
export type ShareAsk = { tool: typeof TOOL; ask: Asked; id: string };

/**
 * What came of it: shared, taken back, or the post was not shown (X showed
 * another page, or none in time).
 */
export type ShareAnswer = { shared: Shared } | { undone: Undone } | { notShown: true };

export function shareAsk(id: string, ask: Asked): ShareAsk {
  return { tool: TOOL, ask, id };
}

/** Whether `message` is a share asked of the page, field by field. */
export function isShareAsk(message: unknown): message is ShareAsk {
  if (typeof message !== "object" || message === null || Array.isArray(message))
    return false;
  const { tool, ask, id, ...rest } = message as Record<string, unknown>;
  return (
    Object.keys(rest).length === 0 &&
    tool === TOOL &&
    (ask === "share" || ask === "undo" || ask === "go" || ask === "settled") &&
    isStatusId(id)
  );
}

/** What the page tells the background script as it begins a step. */
export type StepSaid = { tool: typeof TOOL; begins: Step };

export const stepSaid = (step: Step): StepSaid => ({ tool: TOOL, begins: step });

/** Whether `message` is a step the page says it begins, field by field. */
export function isStepSaid(message: unknown): message is StepSaid {
  if (typeof message !== "object" || message === null || Array.isArray(message))
    return false;
  const { tool, begins, ...rest } = message as Record<string, unknown>;
  return (
    Object.keys(rest).length === 0 &&
    tool === TOOL &&
    (begins === "like" || begins === "repost" || begins === "follow")
  );
}

/** Whether it came from this extension's content script on a page of X's, in the tab `tabId`. */
export const fromXIn = (tabId: number, sender: Browser.runtime.MessageSender) =>
  sender.id === browser.runtime.id &&
  sender.tab?.id === tabId &&
  URL.parse(sender.url ?? "")?.origin === SITE;

/**
 * Which post the element belongs to that Firefox's menu was opened on, by the
 * number Firefox gives it (#100). The page answers the post's id, or null.
 */
export type PostAsk = { tool: typeof TOOL; ask: "postAt"; target: number };

export function postAsk(target: number): PostAsk {
  return { tool: TOOL, ask: "postAt", target };
}

/** Whether `message` asks for a post, field by field. */
export function isPostAsk(message: unknown): message is PostAsk {
  if (typeof message !== "object" || message === null || Array.isArray(message))
    return false;
  const { tool, ask, target, ...rest } = message as Record<string, unknown>;
  return (
    Object.keys(rest).length === 0 &&
    tool === TOOL &&
    ask === "postAt" &&
    Number.isSafeInteger(target)
  );
}

/**
 * Whether it came from this extension's background script: this extension,
 * a page of its own, and no tab, which a content script and a page have.
 */
export function fromBackground(sender: Browser.runtime.MessageSender): boolean {
  return (
    sender.id === browser.runtime.id &&
    sender.tab === undefined &&
    !!sender.url?.startsWith(browser.runtime.getURL("/"))
  );
}

/** Whether `answer` is one the page gives, as the background script reads it. */
export function isShareAnswer(answer: unknown): answer is ShareAnswer {
  if (typeof answer !== "object" || answer === null) return false;
  return "shared" in answer || "undone" in answer || "notShown" in answer;
}
