// How the tool's part in Danbooru's page asks the background script for what
// a web page cannot do: open the options page, and share a post's source on
// X or pixiv (#76). A message names the tool, so that each tool's listener
// answers its own.
//
// The listener answers a content script, which Media Toolkit's never does, and
// so answers only this: a message of the tool's, of a kind it knows, with no
// field it does not know, from this extension's content script on a page of
// Danbooru.
//
// A share goes over a port (`runtime.connect`), so that the page hears each
// step, as EH nHanced's sending of a torrent does: its first message is the
// one it is for, checked as a message is, and it is answered on the port
// alone. It names the post alone, and whether to take the share back: the
// background script asks Danbooru's API for the post's source, as what the
// page says is not trusted. What it does is no more than the owner does by
// hand on X and pixiv, on a click in the page: it touches nothing of
// another tool's but what Twitter nHanced gives for it (`shareOnX`), nothing
// of a session, and no tab but the one it opens.
import { type Browser, browser } from "wxt/browser";
import { keptAwake } from "@/background/awake";
import { showSection } from "@/ui/show-section";
import { Failure, type ShareAsk, type ShareEnd, sharePost } from "./share";
import { SECTION, SITE } from "./site";

const TOOL = "danbooru-nhanced";

/** What the page asks as a message: show the tool's section of the options page. */
type Message = { tool: typeof TOOL; ask: "openOptions" };

/** What the page asks over a port: share a post's source, or take the share back. */
type ShareMessage = { tool: typeof TOOL; ask: "share" } & ShareAsk;

/** Firefox's tab, which the types (Chrome's) lack: the cookie store it is in. */
interface FirefoxTab extends Browser.tabs.Tab {
  cookieStoreId?: string;
}

/** Ask the background script, from the page. */
export async function ask(what: Message["ask"]): Promise<void> {
  await browser.runtime.sendMessage({ tool: TOOL, ask: what } satisfies Message);
}

/** What goes back over the port of a share: each step, then how it ended. */
export type Heard =
  | { step: string }
  | ({ done: string } & Pick<ShareEnd, "shared">)
  | { failed: string };

/** What the page says where the port is gone before the share ended. */
const NO_ANSWER = "The extension's background script did not answer.";

/**
 * Have the background script share a post's source, from the page: `onStep`
 * hears each step; it resolves with what came of it, and rejects with what
 * stood in the way, in words either way.
 */
export function askShare(
  share: ShareAsk,
  onStep: (words: string) => void,
): Promise<ShareEnd> {
  return new Promise((resolve, reject) => {
    const port = browser.runtime.connect({ name: TOOL });
    let ended = false;
    port.onMessage.addListener((heard: unknown) => {
      if (ended || typeof heard !== "object" || heard === null) return;
      if ("step" in heard && typeof heard.step === "string") {
        onStep(heard.step);
        return;
      }
      ended = true;
      port.disconnect();
      if (
        "done" in heard &&
        typeof heard.done === "string" &&
        "shared" in heard &&
        typeof heard.shared === "boolean"
      )
        resolve({ words: heard.done, shared: heard.shared });
      else
        reject(
          new Error(
            "failed" in heard && typeof heard.failed === "string"
              ? heard.failed
              : NO_ANSWER,
          ),
        );
    });
    port.onDisconnect.addListener(() => {
      if (ended) return;
      ended = true;
      reject(new Error(NO_ANSWER));
    });
    port.postMessage({ ...share, tool: TOOL, ask: "share" } satisfies ShareMessage);
  });
}

/** Have the background script answer the tool's messages and ports from its pages on Danbooru. */
export function listen(): void {
  browser.runtime.onMessage.addListener(
    (message: unknown, sender: Browser.runtime.MessageSender) => {
      if (!isMessage(message) || !fromDanbooru(sender)) return undefined;
      return openSection();
    },
  );

  browser.runtime.onConnect.addListener((port: Browser.runtime.Port) => {
    if (port.name !== TOOL) return;
    const sender = port.sender;
    if (!sender || !fromDanbooru(sender)) {
      port.disconnect();
      return;
    }
    let open = true;
    port.onDisconnect.addListener(() => {
      open = false;
    });
    const say = (heard: Heard) => {
      if (open) port.postMessage(heard);
    };
    // The first message is the one the port is for; there is no second.
    const heard = (message: unknown) => {
      port.onMessage.removeListener(heard);
      if (!isShareMessage(message)) {
        port.disconnect();
        return;
      }
      const { post, undo } = message;
      keptAwake(() =>
        sharePost(
          { post, undo },
          {
            store: (sender.tab as FirefoxTab | undefined)?.cookieStoreId,
            step: (words) => say({ step: words }),
          },
        ),
      ).then(
        ({ words, shared }) => say({ done: words, shared }),
        (error: unknown) =>
          say({
            failed:
              error instanceof Failure
                ? error.message
                : "Something went wrong in the extension.",
          }),
      );
    };
    port.onMessage.addListener(heard);
  });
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

/** Whether `message` is a share the port answers, field by field. */
export function isShareMessage(message: unknown): message is ShareMessage {
  if (typeof message !== "object" || message === null || Array.isArray(message))
    return false;
  const { tool, ask: kind, post, undo, ...rest } = message as Record<string, unknown>;
  return (
    Object.keys(rest).length === 0 &&
    tool === TOOL &&
    kind === "share" &&
    typeof post === "number" &&
    Number.isSafeInteger(post) &&
    post > 0 &&
    typeof undo === "boolean"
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
  await showSection(SECTION);
}
