// How the tool's part in Danbooru's page asks the background script for what
// a web page cannot do: open the options page, share a post's source on X or
// pixiv (#76), and ask pixiv whether the work a source names is bookmarked
// (#81). A message names the tool, so that each tool's listener answers its
// own.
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
// another tool's but what Twitter nHanced and Pixiv nHanced give for it
// (`shareOnX`, `shareOnPixiv`), nothing of a session, and no tab but the
// one it opens.
//
// Whether a work is bookmarked is asked as a message, of the work's id
// alone, read as pixiv's digits, for a tab outside containers and private
// windows, whose pixiv is the account's of Firefox's default cookie store.
// It is Pixiv nHanced's ask (`isBookmarked`), with that store's cookies, and
// answers a yes, a no, or that it could not tell, and nothing more of
// pixiv's answer; a tab of another store hears that it could not tell.
import { type Browser, browser } from "wxt/browser";
import { keptAwake } from "@/background/awake";
import { showSection } from "@/ui/show-section";
import { isWorkId } from "../pixiv-nhanced/link";
import { isBookmarked } from "../pixiv-nhanced/on-pixiv";
import { Failure, type ShareAsk, type ShareEnd, sharePost } from "./share";
import { SECTION, SITE } from "./site";

const TOOL = "danbooru-nhanced";

/** What the page asks as a message: show the tool's section of the options page. */
type Message = { tool: typeof TOOL; ask: "openOptions" };

/** What the page asks as a message: whether the work `work` is bookmarked on pixiv. */
type BookmarkMessage = { tool: typeof TOOL; ask: "bookmarked"; work: string };

/** The answer: bookmarked or not, or null where that could not be told. */
export type BookmarkAnswer = { bookmarked: boolean | null };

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

/** The default cookie store: no container, no private window. */
const DEFAULT_STORE = "firefox-default";

/**
 * Whether the work `work` is bookmarked on pixiv, from the page: null where
 * that could not be told, or the background script did not answer.
 */
export async function askBookmarked(work: number): Promise<boolean | null> {
  try {
    const answer: unknown = await browser.runtime.sendMessage({
      tool: TOOL,
      ask: "bookmarked",
      work: String(work),
    } satisfies BookmarkMessage);
    if (typeof answer !== "object" || answer === null || !("bookmarked" in answer))
      return null;
    return typeof answer.bookmarked === "boolean" ? answer.bookmarked : null;
  } catch {
    return null;
  }
}

/** What goes back over the port of a share: each step, then how it ended. */
export type Heard =
  | { step: string }
  | ({ done: string } & Omit<ShareEnd, "words">)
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
        typeof heard.shared === "boolean" &&
        "fellShort" in heard &&
        typeof heard.fellShort === "boolean"
      )
        resolve({
          words: heard.done,
          shared: heard.shared,
          fellShort: heard.fellShort,
        });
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
      if (!fromDanbooru(sender)) return undefined;
      if (isMessage(message)) return openSection();
      if (isBookmarkMessage(message)) return bookmarkedFor(message.work, sender);
      return undefined;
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
        ({ words, ...end }) => say({ done: words, ...end }),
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

/** Whether `message` asks whether a work is bookmarked, field by field. */
export function isBookmarkMessage(message: unknown): message is BookmarkMessage {
  if (typeof message !== "object" || message === null || Array.isArray(message))
    return false;
  const { tool, ask: kind, work, ...rest } = message as Record<string, unknown>;
  return (
    Object.keys(rest).length === 0 &&
    tool === TOOL &&
    kind === "bookmarked" &&
    isWorkId(work)
  );
}

/**
 * Whether the work is bookmarked, as pixiv tells the account of Firefox's
 * default cookie store: asked only for a tab of that store.
 */
async function bookmarkedFor(
  work: string,
  sender: Browser.runtime.MessageSender,
): Promise<BookmarkAnswer> {
  if ((sender.tab as FirefoxTab | undefined)?.cookieStoreId !== DEFAULT_STORE)
    return { bookmarked: null };
  return { bookmarked: await keptAwake(() => isBookmarked(work)) };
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
