// How the tool's pages ask its background part (`send.ts`) for something. A
// message names the tool, so that each tool's listener answers its own.
import { type Browser, browser } from "wxt/browser";
import {
  type Reached,
  type SiteResult,
  type SiteStanding,
  send,
  sites,
  status,
  unfinished,
} from "./send";
import type { Begun } from "./settings";

const TOOL = "media-toolkit";

type Asks = {
  /** Whether the app is there and takes the token. */
  status: { args: object; answer: Reached<null> };
  /** The app's sites, with whether the extension may read each. */
  sites: { args: object; answer: Reached<SiteStanding[]> };
  /** Send the sites named, or every wanted one. */
  send: { args: { sites?: string[] }; answer: Reached<SiteResult[]> };
  /** The last sending, where it began and was never through. */
  unfinished: { args: object; answer: Begun | null };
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
      return status();
    case "sites":
      return sites();
    case "send":
      return send(message.sites);
    case "unfinished":
      return unfinished();
  }
}

function isMessage(message: unknown): message is Message {
  if (typeof message !== "object" || message === null) return false;
  if (!("tool" in message) || message.tool !== TOOL || !("ask" in message))
    return false;
  if (
    message.ask === "status" ||
    message.ask === "sites" ||
    message.ask === "unfinished"
  )
    return true;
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
