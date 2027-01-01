// How the tool's parts ask the background script (#129). Its part in a site's
// page says what the page is about, and hears nothing back: not what was
// found, no address, no key, not even that there is a Shoko. The popup asks
// what is known of the tab it was opened over, answers "Maybe this one?" and
// takes that back. The options page has Shoko asked, and says that what the
// icons go by has changed. A message names the tool, so that each tool's
// listener answers its own.
//
// The listener answers only this: a message of the tool's, of a kind it
// knows, each of its fields what that kind takes and no field more, from whom
// the kind is for. `page` is for this extension's content script, in the main
// frame of a page of one of the sites, and of that page; every other kind is
// for the extension's own pages alone. A kind is one entry of `KINDS`.
//
// What it does for a page is to set the icon of the page's own tab, and to
// have Shoko, and AniList for one of its pages, asked with GET for what is
// due (`look.ts`). In a private window nothing is asked or kept: the icon and
// the popup go by what is known already.
import { type Browser, browser } from "wxt/browser";
import { keptAwake } from "@/background/awake";
import { mayReach } from "@/server/address";
import { keepAnswers, takeBack } from "./answers";
import { ASKED } from "./library";
import { askAbout, askLibraryNow, look, type Seen } from "./look";
import { mark, markAll, openPages } from "./marks";
import { isPage, pageOf, TOOL } from "./pages";
import { outOf } from "./series";
import { getShoko } from "./settings";
import { seriesAddress } from "./shoko";
import { type Page, siteOf } from "./sites";
import type { Answer, Candidate } from "./tell";
import { type Count, countOf } from "./words";

/** What a test of the connection said. */
export type Tested = { connected: boolean; words: string };

/** A series the owner is asked about: "Maybe this one?" */
export type Maybe = {
  /** AniDB's number, by which the popup answers. */
  anidb: number;
  name: string;
  year: number | null;
  /** How many episodes it has. */
  episodes: number;
};

/** What the popup shows of the tab it was opened over. */
export type Shown = {
  /** What the site calls itself. */
  site: string;
  /** What has to be done on the options page before Shoko can be asked. */
  needs: "address" | "leave" | null;
  /** What stood in the way when Shoko was last asked for its series. */
  failed: string | null;
  /** When its series were asked: null where nothing is kept of it. */
  asOf: number | null;
  /** The tab is a private window's: nothing is asked for it, and nothing is kept. */
  isPrivate: boolean;
  told:
    | { is: "there"; name: string; address: string; count: Count; said: boolean }
    | { is: "maybe"; candidates: Maybe[] }
    | { is: "not"; regular: boolean; said: boolean }
    | { is: "unknown"; why: "asking" | "unlisted"; regular: boolean };
};

/** How much is asked before the popup is answered: nothing, what is due, or everything now. */
export type How = "kept" | "due" | "now";

type Asks = {
  /** What the page is, and is about: the icon of its tab says what is known of it. */
  page: { args: { page: Page }; answer: null };
  /** What is known of the tab's page: null where it is about no series. */
  tab: { args: { tab: number; how: How }; answer: Shown | null };
  /** "Yes, this one", by AniDB's number, or "None of these". */
  answer: { args: { tab: number; is: number | null }; answer: Shown | null };
  /** Take back what was answered of the tab's page. */
  takeBack: { args: { tab: number }; answer: Shown | null };
  /** Ask Shoko for its version and its series. */
  askLibrary: { args: Record<string, never>; answer: Tested };
  /** What the icons go by has changed: say them anew. */
  remark: { args: Record<string, never>; answer: null };
};

type Kind<K extends keyof Asks> = {
  /** Who it is for: the tool's part in the sites' pages, or the extension's own pages. */
  from: "site" | "page";
  /** What each field of the message must be, beside `tool` and `ask`. */
  fields: { [F in keyof Asks[K]["args"]]-?: (value: unknown) => boolean };
  answer: (
    args: Asks[K]["args"],
    sender: Browser.runtime.MessageSender,
  ) => Promise<Asks[K]["answer"]>;
};

const isNumber = (value: unknown): boolean =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** Each kind of message the listener answers. */
const KINDS: { [K in keyof Asks]: Kind<K> } = {
  page: {
    from: "site",
    fields: { page: isPage },
    answer: async ({ page }, { tab }) => {
      if (tab?.id === undefined) return null;
      const { id, incognito } = tab;
      // The page does not wait for it: there is nothing it would hear.
      void keptAwake(() => markPage(id, page, incognito)).catch(() => undefined);
      return null;
    },
  },
  tab: {
    from: "page",
    fields: {
      tab: isNumber,
      how: (value) => value === "kept" || value === "due" || value === "now",
    },
    answer: ({ tab, how }) => keptAwake(() => showTab(tab, how)),
  },
  answer: {
    from: "page",
    fields: { tab: isNumber, is: (value) => value === null || isNumber(value) },
    answer: ({ tab, is }) => answerTab(tab, is),
  },
  takeBack: {
    from: "page",
    fields: { tab: isNumber },
    answer: ({ tab }) => takeBackTab(tab),
  },
  askLibrary: {
    from: "page",
    fields: {},
    answer: async () => {
      const tested = await keptAwake(askLibraryNow);
      await followUp();
      return tested;
    },
  },
  remark: {
    from: "page",
    fields: {},
    answer: async () => {
      await markAll();
      return null;
    },
  },
};

/** Mark a tab by what is kept, then again as what is due is answered. */
async function markPage(tab: number, page: Page, isPrivate: boolean): Promise<void> {
  await mark(tab, page);
  if (isPrivate) return;
  // Another tab can be about a series that came to Shoko since.
  if (await askAbout(page, {}, () => mark(tab, page))) await followUp();
}

/**
 * Something new is known: say it on each tab, then ask what the pages that
 * are open need beside it, one after the other. Whether its episode is there
 * was not asked for a page whose series was not known until now. Nobody waits
 * for that.
 */
async function followUp(): Promise<void> {
  await markAll();
  void keptAwake(async () => {
    for (const { id, page, isPrivate } of await openPages())
      if (!isPrivate && (await askAbout(page, {}, () => mark(id, page))))
        await markAll();
  }).catch(() => undefined);
}

/** The tab of the popup, and what its page says. */
async function openTab(id: number) {
  const tab = await browser.tabs.get(id).catch(() => null);
  const page = tab && (await pageOf(tab));
  return page ? { page, isPrivate: tab.incognito } : null;
}

async function showTab(id: number, how: How): Promise<Shown | null> {
  const open = await openTab(id);
  if (!open) return null;
  const { page, isPrivate } = open;
  if (how !== "kept" && !isPrivate) {
    const asked = await askAbout(page, { now: how === "now", episodes: true });
    await (asked ? followUp() : mark(id, page));
  }
  return shownOf(page, await look(page), isPrivate);
}

/** What of it the popup shows. */
async function shownOf(
  page: Page,
  seen: Seen,
  isPrivate: boolean,
): Promise<Shown | null> {
  const { told, asOf } = seen;
  const site = siteOf(page.url);
  if (!site || told.is === "nothing") return null;
  const [shoko, asked] = await Promise.all([getShoko(), ASKED.get()]);
  const shared = {
    site: site.name,
    needs: !shoko.url
      ? ("address" as const)
      : (await mayReach(shoko.url))
        ? null
        : ("leave" as const),
    failed: asked?.failed ?? null,
    asOf,
    isPrivate,
  };
  const count = countOf(seen);
  if (told.is === "there" && count)
    return {
      ...shared,
      told: {
        is: "there",
        name: told.series.name,
        address: seriesAddress(shoko, told.series.id),
        count,
        said: told.said.length > 0,
      },
    };
  if (told.is === "maybe")
    return {
      ...shared,
      told: { is: "maybe", candidates: told.candidates.map(maybeOf) },
    };
  if (told.is === "not")
    return {
      ...shared,
      told: { is: "not", regular: told.regular, said: told.said.length > 0 },
    };
  return told.is === "unknown" ? { ...shared, told } : null;
}

const maybeOf = ({ series }: Candidate): Maybe => ({
  anidb: series.anidb,
  name: series.name,
  year: series.year,
  episodes: series.total ?? outOf(series),
});

/** Keep what the owner answers of the tab's page, where it is asked about. */
async function answerTab(id: number, is: number | null): Promise<Shown | null> {
  const open = await openTab(id);
  if (!open) return null;
  const { told } = await look(open.page);
  // Answered in another window meanwhile, or the page went on.
  if (told.is === "maybe" && !open.isPrivate) {
    await keepAnswers(answersOf(told.candidates, is));
    await followUp();
  }
  return shownOf(open.page, await look(open.page), open.isPrivate);
}

/** What is kept of an answer: that the name is this series', or that it is none of these. */
function answersOf(
  candidates: readonly Candidate[],
  is: number | null,
): Record<string, Answer> {
  const answers: Record<string, Answer> = {};
  for (const { series, key } of candidates) {
    if (is !== null) {
      if (series.anidb === is) answers[key] = { is };
      continue;
    }
    const before = answers[key];
    const not = before && "not" in before ? before.not : [];
    answers[key] = { not: [...not, series.anidb] };
  }
  return answers;
}

async function takeBackTab(id: number): Promise<Shown | null> {
  const open = await openTab(id);
  if (!open) return null;
  const { told } = await look(open.page);
  if ((told.is === "there" || told.is === "not") && told.said.length) {
    await takeBack(told.said);
    await markAll();
  }
  return shownOf(open.page, await look(open.page), open.isPrivate);
}

type Message = {
  [K in keyof Asks]: { tool: typeof TOOL; ask: K } & Asks[K]["args"];
}[keyof Asks];

/** Ask the background script. */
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

/** Have the background script answer the tool's messages. */
export function listen(): void {
  browser.runtime.onMessage.addListener(
    (message: unknown, sender: Browser.runtime.MessageSender) => {
      if (!isMessage(message)) return undefined;
      const { tool: _tool, ask: kind, ...args } = message;
      const isFrom =
        KINDS[kind].from === "site"
          ? "page" in message && fromSite(message.page, sender)
          : fromOwnPage(sender);
      return isFrom
        ? answer(kind, args as Asks[typeof kind]["args"], sender)
        : undefined;
    },
  );
}

function answer<K extends keyof Asks>(
  kind: K,
  args: Asks[K]["args"],
  sender: Browser.runtime.MessageSender,
): Promise<Asks[K]["answer"]> {
  return KINDS[kind].answer(args, sender);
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

/**
 * Whether it came from this extension's content script in a tab's own page
 * (not a frame in it), on one of the sites, and is about a page of that site.
 */
function fromSite({ url }: Page, sender: Browser.runtime.MessageSender): boolean {
  const site = siteOf(sender.url);
  return (
    sender.id === browser.runtime.id &&
    !!sender.tab &&
    sender.frameId === 0 &&
    !!site &&
    siteOf(url) === site
  );
}

/** Whether it came from one of the extension's own pages. */
function fromOwnPage(sender: Browser.runtime.MessageSender): boolean {
  return (
    sender.id === browser.runtime.id &&
    !!sender.url?.startsWith(browser.runtime.getURL("/"))
  );
}
