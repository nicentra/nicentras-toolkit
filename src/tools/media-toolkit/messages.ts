// How the tool's pages ask its background part (`send.ts`) for something. A
// message names the tool, so that each tool's listener answers its own.
import { type Browser, browser } from "wxt/browser";
import type { Outcome } from "./app";
import { appAnswered, followSwitch } from "./auto-send";
import {
  check,
  type Reached,
  type SiteResult,
  type SiteStanding,
  send,
  sites,
  status,
  type Unfinished,
  unfinished,
} from "./send";
import type { Answer } from "./settings";

const TOOL = "media-toolkit";

type Asks = {
  /** Whether the app is there and takes the token. */
  status: { args: object; answer: Reached<null> };
  /** The app's sites, with whether the extension may read each. */
  sites: { args: object; answer: Reached<SiteStanding[]> };
  /** Send the sites named, or every wanted one. */
  send: { args: { sites?: string[] }; answer: Reached<SiteResult[]> };
  /** The last sending, where it began and was never through, and how far it got. */
  unfinished: { args: object; answer: Unfinished | null };
  /** Have the app ask a site who is signed in, and keep the answer. */
  check: { args: { site: string }; answer: Reached<Outcome<Answer>> };
  /** Whether sites are sent by themselves was changed: do as it says from now on. */
  followSwitch: { args: object; answer: null };
};

type Message = {
  [K in keyof Asks]: { tool: typeof TOOL; ask: K } & Asks[K]["args"];
}[keyof Asks];

/** Ask the tool's background part, from a page of the extension. */
export async function ask<K extends keyof Asks>(
  what: K,
  args: Asks[K]["args"] = {},
): Promise<Asks[K]["answer"]> {
  return await browser.runtime.sendMessage({ ...args, tool: TOOL, ask: what });
}

/**
 * Have the background script answer the tool's messages: those from the
 * extension's own pages, never from a content script in a web page.
 */
export function listen(): void {
  browser.runtime.onMessage.addListener(
    (message: unknown, sender: Browser.runtime.MessageSender) => {
      if (!isMessage(message) || !fromOwnPage(sender)) return undefined;
      return answer(message);
    },
  );
}

function answer(message: Message): Promise<Asks[keyof Asks]["answer"]> {
  switch (message.ask) {
    case "status":
      // Asked as the popup or the options page is opened: where the app is
      // there, what waited for it goes, and holds up no answer.
      return status().then((reached) => {
        if (reached.kind === "done") appAnswered().catch(() => undefined);
        return reached;
      });
    case "sites":
      return sites();
    case "send":
      return send(message.sites);
    case "unfinished":
      return unfinished();
    case "check":
      return check(message.site);
    case "followSwitch":
      return followSwitch();
  }
}

function isMessage(message: unknown): message is Message {
  if (typeof message !== "object" || message === null) return false;
  if (!("tool" in message) || message.tool !== TOOL || !("ask" in message))
    return false;
  if (
    message.ask === "status" ||
    message.ask === "sites" ||
    message.ask === "unfinished" ||
    message.ask === "followSwitch"
  )
    return true;
  if (message.ask === "check")
    return "site" in message && typeof message.site === "string";
  if (message.ask !== "send") return false;
  const named = "sites" in message ? message.sites : undefined;
  return (
    named === undefined ||
    (Array.isArray(named) && named.every((site) => typeof site === "string"))
  );
}

function fromOwnPage(sender: Browser.runtime.MessageSender): boolean {
  return (
    sender.id === browser.runtime.id &&
    !!sender.url?.startsWith(browser.runtime.getURL("/"))
  );
}
