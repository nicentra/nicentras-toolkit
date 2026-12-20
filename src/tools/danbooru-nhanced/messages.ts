// How the tool's part in Danbooru's page asks the background script for what
// a web page cannot do: open the options page. A message names the tool, so
// that each tool's listener answers its own.
//
// The listener answers a content script, which Media Toolkit's never does, and
// so answers only this: a message of the tool's, of a kind it knows, with no
// field it does not know, from this extension's content script on a page of
// Danbooru. Nothing it does reads or touches anything of another tool's, of a
// session, or of the owner's other tabs.
import { type Browser, browser } from "wxt/browser";
import { SECTION, SITE } from "./site";

const TOOL = "danbooru-nhanced";

/** What the page asks: show the tool's section of the options page. */
type Message = { tool: typeof TOOL; ask: "openOptions" };

/** Ask the background script, from the page. */
export async function ask(what: Message["ask"]): Promise<void> {
  await browser.runtime.sendMessage({ tool: TOOL, ask: what } satisfies Message);
}

/** Have the background script answer the tool's messages from its pages on Danbooru. */
export function listen(): void {
  browser.runtime.onMessage.addListener(
    (message: unknown, sender: Browser.runtime.MessageSender) => {
      if (!isMessage(message) || !fromDanbooru(sender)) return undefined;
      return openSection();
    },
  );
}

/** Whether `message` is one the listener answers, field by field. */
export function isMessage(message: unknown): message is Message {
  if (typeof message !== "object" || message === null) return false;
  const fields = Object.keys(message);
  return (
    fields.length === 2 &&
    "tool" in message &&
    message.tool === TOOL &&
    "ask" in message &&
    message.ask === "openOptions"
  );
}

/** Whether it came from this extension's content script on a page of Danbooru. */
export function fromDanbooru(sender: Browser.runtime.MessageSender): boolean {
  if (sender.id !== browser.runtime.id || !sender.url) return false;
  try {
    return new URL(sender.url).origin === SITE;
  } catch {
    return false;
  }
}

/**
 * Show the tool's section of the options page: in the tab where the page is
 * open already, which is brought to the front and goes to the section, or
 * else in a new tab.
 */
export async function openSection(): Promise<void> {
  const page = browser.runtime.getURL("/options.html");
  const address = `${page}#${SECTION}`;
  // The extension sees the addresses of its own pages without a permission.
  const open = (await browser.tabs.query({})).find(
    (tab) => tab.url?.split("#")[0] === page,
  );
  if (open?.id === undefined) {
    await browser.tabs.create({ url: address, active: true });
    return;
  }
  await browser.tabs.update(open.id, { url: address, active: true });
  await browser.windows.update(open.windowId, { focused: true });
}
