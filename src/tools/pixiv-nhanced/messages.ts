// What the background script may ask of Pixiv nHanced's part in the page of
// a work, which it opened in its hidden tab (`on-pixiv.ts`): to share the
// work, or to take a share back, by the share button's steps (#80), which
// Danbooru nHanced has done through `shareOnPixiv`; or to follow its artist
// alone, for the tool's own preview over pixiv's lists (#95), whose pages
// have no Follow button (`follow.ts`).
//
// The page takes the message only from this extension's background script
// (`fromBackground`), never from a page or another extension, and only of
// this form: the tool, what is asked and the work's id, and no field more.
import { type Browser, browser } from "wxt/browser";
import { isWorkId } from "./link";
import type { Shared, Undone } from "./page/steps";

const TOOL = "pixiv-nhanced";

/** Share the work of `id`, take its share back (`undo`), or only follow its artist. */
export type Asked = "share" | "undo" | "follow";
export type ShareAsk = { tool: typeof TOOL; ask: Asked; id: string };

/**
 * What came of it: shared (a follow alone is a share whose bookmark was not
 * asked for), taken back, or the work was not shown (pixiv showed another
 * page, or none in time).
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
    (ask === "share" || ask === "undo" || ask === "follow") &&
    isWorkId(id)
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
