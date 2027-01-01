// The preview's way to its settings (#97): its gear opens the options page at
// the preview's group, which a content script cannot do itself, so it asks
// the background script.
//
// The message is the tool and what is asked, and no field more. The listener
// answers only this extension's content script on a page of pixiv's, and does
// this one thing: where the page is to go is its own word, not the message's.
import { type Browser, browser } from "wxt/browser";
import { showSection } from "@/ui/show-section";
import { fromPixiv } from "./follow";
import { PREVIEW_SECTION } from "./site";

const TOOL = "pixiv-nhanced";

/** What the page asks: show the preview's settings on the options page. */
type OpenMessage = { tool: typeof TOOL; ask: "openOptions" };

/** Have the background script show the preview's settings, from the page. */
export async function askOptions(): Promise<void> {
  await browser.runtime.sendMessage({
    tool: TOOL,
    ask: "openOptions",
  } satisfies OpenMessage);
}

/** Have the background script answer the preview's gear. */
export function listen(): void {
  browser.runtime.onMessage.addListener(
    (message: unknown, sender: Browser.runtime.MessageSender) =>
      isOpenMessage(message) && fromPixiv(sender)
        ? showSection(PREVIEW_SECTION)
        : undefined,
  );
}

/** Whether `message` asks for the options page, field by field. */
function isOpenMessage(message: unknown): message is OpenMessage {
  if (typeof message !== "object" || message === null || Array.isArray(message))
    return false;
  const { tool, ask, ...rest } = message as Record<string, unknown>;
  return Object.keys(rest).length === 0 && tool === TOOL && ask === "openOptions";
}
