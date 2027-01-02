// How the tool's parts ask the background script for what they cannot do
// themselves. Its part in E-Hentai's page asks to open the options page, for
// the artists the site's API suggests, which the page's own realm could ask
// only within the site's CORS, to send a gallery's torrent to the application
// the owner chose (Transmission or qBittorrent), what is known of the
// galleries it shows, and to open one in LANraragi. Its section of the options
// page asks to test the connection to either application, and has LANraragi
// asked. A message names the tool, so that each tool's listener answers its
// own.
//
// The listener answers only this: a message of the tool's, of a kind it
// knows, each of its fields what that kind takes and no field more, from
// whom the kind is for. A kind of the page is answered for this extension's
// content script on a page of E-Hentai or ExHentai; the test of a
// connection, for the extension's own pages alone.
//
// What it does for the page is no more than the site's page could do
// itself, with one exception. It sends the site's API what was typed and
// asks it for a gallery's title and its torrents' hashes, without the
// browser's cookies; it downloads a torrent of the site's tracker with the
// browser's cookies, as the page's own link does. The exception is the
// torrent application: a torrent of the tracker, of the gallery the message
// names, added and renamed, is the one thing the page can have done with
// Transmission's password or qBittorrent's key, and only on a click in the
// page. Either goes into the requests to its application and nowhere else: the
// page hears each step and how it ended, in words, and nothing of the
// settings. Which application it is, the page does not say.
//
// Of LANraragi the page hears which of the galleries it named are in the
// library, or are newer than one there, and no more: the page names a
// gallery by its number, and the background script opens it there, so that
// neither the address nor the key is ever in the page. Its asking has the
// library looked at again where that is due (`library-asking.ts`).
//
// The sending of a torrent goes over a port (`runtime.connect`), so that the
// page hears each step: a port is held to the rule of a message, its first
// message is the one it is for, and it is answered on the port alone. A
// kind of message is one entry of `KINDS`.
import { type Browser, browser } from "wxt/browser";
import { keptAwake } from "@/background/awake";
import { wordsOf } from "@/server/failure";
import { showSection } from "@/ui/show-section";
import { isGid, isToken, type Named } from "./gdata";
import type { Known } from "./library";
import {
  askLibraryNow,
  knownGalleries,
  lookAgain,
  openArchive,
} from "./library-asking";
import { API, SECTION, SITES } from "./site";
import {
  isTorrentAddress,
  MOST_HEADING,
  sendTorrent,
  testTorrentApp,
  type TorrentAsk,
} from "./torrent";
import { isTorrentApp, type TorrentApp } from "./torrent-apps";

const TOOL = "eh-nhanced";

/** The most that is sent of what is typed: as long as a search of the site can be. */
export const MOST_TYPED = 200;

/** The most galleries a page asks about at once. */
export const MOST_GALLERIES = 200;

/** What a test of the connection to a server of the owner's said. */
export type Tested = { connected: boolean; words: string };

type Asks = {
  /** Show the tool's section of the options page. */
  openOptions: { args: Record<string, never>; answer: null };
  /** The artists the site suggests for what is typed, in the site's order. */
  suggest: { args: { text: string }; answer: string[] };
  /** Send a gallery's torrent to the application chosen, over a port: each step, then what came of it. */
  sendTorrent: { args: TorrentAsk; answer: string };
  /** Ask Transmission or qBittorrent for its version, from the options page. */
  testTorrentApp: { args: { app: TorrentApp }; answer: Tested };
  /** What of the library is known of the galleries a page shows. */
  known: { args: { galleries: Named[] }; answer: Known[] };
  /** Open a gallery's archive in LANraragi: why not, where it can't be. */
  openArchive: { args: { gid: string }; answer: string | null };
  /** Ask LANraragi for its archives, from the options page. */
  askLibrary: { args: Record<string, never>; answer: Tested };
};

/** Who a kind of message is for: the tool's part in the sites' pages, or the extension's own pages. */
type From = "site" | "page";

type Kind<K extends keyof Asks> = {
  from: From;
  /** Whether it is asked over a port, which hears each step, rather than as a message. */
  port?: true;
  /** What each field of the message must be, beside `tool` and `ask`. */
  fields: { [F in keyof Asks[K]["args"]]-?: (value: unknown) => boolean };
  answer: (args: Asks[K]["args"], asker: Asker) => Promise<Asks[K]["answer"]>;
};

/** Who asked, and how a step is said to them. */
type Asker = { sender: Browser.runtime.MessageSender; step: (words: string) => void };

/** Firefox's tab, which the types (Chrome's) lack: the cookie store it is in. */
interface FirefoxTab extends Browser.tabs.Tab {
  cookieStoreId?: string;
}

/** Each kind of message the listener answers: who for, its fields, and what answers it. */
const KINDS: { [K in keyof Asks]: Kind<K> } = {
  openOptions: {
    from: "site",
    fields: {},
    answer: async () => {
      await showSection(SECTION);
      return null;
    },
  },
  suggest: {
    from: "site",
    fields: {
      text: (value) => typeof value === "string" && value.length <= MOST_TYPED,
    },
    answer: ({ text }) => suggestArtists(text),
  },
  sendTorrent: {
    from: "site",
    port: true,
    fields: {
      // A torrent of the tracker: whether it is the gallery's, `sendTorrent` finds out.
      url: isTorrentAddress,
      gid: isGid,
      token: isToken,
      heading: (value) => typeof value === "string" && value.length <= MOST_HEADING,
    },
    answer: (ask, { sender, step }) =>
      keptAwake(() =>
        sendTorrent(ask, {
          store: (sender.tab as FirefoxTab | undefined)?.cookieStoreId,
          step,
        }),
      ),
  },
  testTorrentApp: {
    from: "page",
    fields: { app: isTorrentApp },
    answer: ({ app }) => keptAwake(() => testTorrentApp(app)),
  },
  known: {
    from: "site",
    fields: { galleries: areGalleries },
    answer: ({ galleries }, { sender }) => {
      // The page is answered from what is kept, and hears of what changes. A
      // private window has nothing asked or kept of the galleries it shows.
      if (!sender.tab?.incognito)
        void keptAwake(() => lookAgain(galleries)).catch(() => undefined);
      return knownGalleries(galleries);
    },
  },
  openArchive: {
    from: "site",
    fields: { gid: isGid },
    answer: ({ gid }, { sender }) => openArchive(gid, sender.tab),
  },
  askLibrary: {
    from: "page",
    fields: {},
    answer: () => keptAwake(askLibraryNow),
  },
};

/** Whether `value` names galleries, each by its number and its token alone, and not too many. */
function areGalleries(value: unknown): value is Named[] {
  return (
    Array.isArray(value) &&
    value.length <= MOST_GALLERIES &&
    (value as unknown[]).every((gallery) => {
      if (typeof gallery !== "object" || gallery === null) return false;
      const { gid, token, ...others } = gallery as Record<string, unknown>;
      return isGid(gid) && isToken(token) && !Object.keys(others).length;
    })
  );
}

type Message = {
  [K in keyof Asks]: { tool: typeof TOOL; ask: K } & Asks[K]["args"];
}[keyof Asks];

/** Ask the background script, from the page or from the options page: a kind asked as a message. */
export async function ask<K extends Exclude<keyof Asks, "sendTorrent">>(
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

/** What goes back over the port of a sending: each step, then how it ended. */
export type Heard = { step: string } | { done: string } | { failed: string };

/** What the page says where the port is gone before the sending ended. */
const NO_ANSWER = "The extension's background script did not answer.";

/**
 * Have the background script send a gallery's torrent to the application
 * chosen, from the page: `onStep` hears each step; it resolves with what came of it, and
 * rejects with what stood in the way, in words either way.
 */
export function askSendTorrent(
  args: TorrentAsk,
  onStep: (words: string) => void,
): Promise<string> {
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
      if ("done" in heard && typeof heard.done === "string") resolve(heard.done);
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
    port.postMessage({ ...args, tool: TOOL, ask: "sendTorrent" });
  });
}

/** Have the background script answer the tool's messages and ports. */
export function listen(): void {
  browser.runtime.onMessage.addListener(
    (message: unknown, sender: Browser.runtime.MessageSender) => {
      if (!isMessage(message)) return undefined;
      const { tool: _tool, ask: kind, ...args } = message;
      const { port, from } = KINDS[kind];
      if (port || !isFrom(from, sender)) return undefined;
      return answer(kind, args as Asks[typeof kind]["args"], {
        sender,
        step: () => undefined,
      });
    },
  );

  browser.runtime.onConnect.addListener((port: Browser.runtime.Port) => {
    if (port.name !== TOOL) return;
    const sender = port.sender;
    if (!sender || !fromSite(sender)) {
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
      if (!isMessage(message)) {
        port.disconnect();
        return;
      }
      const { tool: _tool, ask: kind, ...args } = message;
      // The sending of a torrent is the one kind asked over a port.
      if (kind !== "sendTorrent" || !isFrom(KINDS[kind].from, sender)) {
        port.disconnect();
        return;
      }
      KINDS.sendTorrent
        .answer(args as TorrentAsk, { sender, step: (words) => say({ step: words }) })
        .then(
          (done) => say({ done }),
          (error: unknown) => say({ failed: wordsOf(error) }),
        );
    };
    port.onMessage.addListener(heard);
  });
}

function answer<K extends keyof Asks>(
  kind: K,
  args: Asks[K]["args"],
  asker: Asker,
): Promise<Asks[K]["answer"]> {
  return KINDS[kind].answer(args, asker);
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

function isFrom(from: From, sender: Browser.runtime.MessageSender): boolean {
  return from === "site" ? fromSite(sender) : fromOwnPage(sender);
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

/** Whether it came from one of the extension's own pages, as Media Toolkit's listener takes it. */
export function fromOwnPage(sender: Browser.runtime.MessageSender): boolean {
  return (
    sender.id === browser.runtime.id &&
    !!sender.url?.startsWith(browser.runtime.getURL("/"))
  );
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
