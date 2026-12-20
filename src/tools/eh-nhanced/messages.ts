// How the tool's part in E-Hentai's page asks the background script for what
// a web page cannot do: open the options page, and ask the site's API for
// the artists it suggests, which the page's own realm could ask only within
// the site's CORS. A message names the tool, so that each tool's listener
// answers its own.
//
// The listener answers a content script, and so answers only this: a message
// of the tool's, of a kind it knows, each of its fields what that kind takes
// and no field more, from this extension's content script on a page of
// E-Hentai or ExHentai. What it does is no more than the site's page could
// do itself: it sends the site's API what was typed, without the browser's
// cookies, and reads nothing of another tool's, of a session or of the
// owner's other tabs. A kind of message is one entry of `KINDS`.
import { type Browser, browser } from "wxt/browser";
import { showSection } from "@/ui/show-section";
import { API, SECTION, SITES } from "./site";

const TOOL = "eh-nhanced";

/** The most that is sent of what is typed: as long as a search of the site can be. */
export const MOST_TYPED = 200;

type Asks = {
  /** Show the tool's section of the options page. */
  openOptions: { args: Record<string, never>; answer: null };
  /** The artists the site suggests for what is typed, in the site's order. */
  suggest: { args: { text: string }; answer: string[] };
};

type Kind<K extends keyof Asks> = {
  /** What each field of the message must be, beside `tool` and `ask`. */
  fields: { [F in keyof Asks[K]["args"]]-?: (value: unknown) => boolean };
  answer: (args: Asks[K]["args"]) => Promise<Asks[K]["answer"]>;
};

/** Each kind of message the listener answers: its fields, and what answers it. */
const KINDS: { [K in keyof Asks]: Kind<K> } = {
  openOptions: {
    fields: {},
    answer: async () => {
      await showSection(SECTION);
      return null;
    },
  },
  suggest: {
    fields: {
      text: (value) => typeof value === "string" && value.length <= MOST_TYPED,
    },
    answer: ({ text }) => suggestArtists(text),
  },
};

type Message = {
  [K in keyof Asks]: { tool: typeof TOOL; ask: K } & Asks[K]["args"];
}[keyof Asks];

/** Ask the background script, from the page. */
export async function ask<K extends keyof Asks>(
  what: K,
  ...[args]: Asks[K]["args"] extends Record<string, never>
    ? []
    : [args: Asks[K]["args"]]
): Promise<Asks[K]["answer"]> {
  return (await browser.runtime.sendMessage({
    ...args,
    tool: TOOL,
    ask: what,
  })) as Asks[K]["answer"];
}

/** Have the background script answer the tool's messages from its pages on the sites. */
export function listen(): void {
  browser.runtime.onMessage.addListener(
    (message: unknown, sender: Browser.runtime.MessageSender) => {
      if (!isMessage(message) || !fromSite(sender)) return undefined;
      const { tool: _tool, ask: kind, ...args } = message;
      return answer(kind, args as Asks[typeof kind]["args"]);
    },
  );
}

function answer<K extends keyof Asks>(
  kind: K,
  args: Asks[K]["args"],
): Promise<Asks[K]["answer"]> {
  return KINDS[kind].answer(args);
}

/** Whether `message` is one the listener answers, field by field. */
export function isMessage(message: unknown): message is Message {
  if (typeof message !== "object" || message === null || Array.isArray(message))
    return false;
  const { tool, ask: kind, ...args } = message as Record<string, unknown>;
  if (tool !== TOOL || typeof kind !== "string" || !Object.hasOwn(KINDS, kind))
    return false;
  const fields: Record<string, (value: unknown) => boolean> =
    KINDS[kind as keyof Asks].fields;
  const wanted = Object.keys(fields);
  return (
    Object.keys(args).length === wanted.length &&
    wanted.every((name) => Object.hasOwn(args, name) && fields[name]?.(args[name]))
  );
}

/** Whether it came from this extension's content script on a page of the sites. */
export function fromSite(sender: Browser.runtime.MessageSender): boolean {
  if (sender.id !== browser.runtime.id || !sender.url) return false;
  try {
    const { origin } = new URL(sender.url);
    return SITES.some((site) => site === origin);
  } catch {
    return false;
  }
}

/**
 * The artists the site suggests for `text`, in the order its API ranks them,
 * as the user script asks it: `tagsuggest` of `a:<text>`, without the
 * browser's cookies.
 */
export async function suggestArtists(text: string): Promise<string[]> {
  const response = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ method: "tagsuggest", text: `a:${text}` }),
    credentials: "omit",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`The site's API answered ${response.status}.`);
  return artistsIn(await response.text());
}

/**
 * The artists' names in the API's answer, in the order they are written:
 * its keys are the tags' ids, which `JSON.parse` would put in the order of
 * their numbers, so the names are read from the text, as the script reads
 * them.
 */
export function artistsIn(body: string): string[] {
  const names: string[] = [];
  for (const [, name] of body.matchAll(
    /"ns"\s*:\s*"artist"\s*,\s*"tn"\s*:\s*("(?:[^"\\]|\\.)*")/g,
  )) {
    try {
      const read = JSON.parse(name ?? "") as unknown;
      if (typeof read === "string") names.push(read);
    } catch {
      // Not a name: passed over.
    }
  }
  return names;
}
