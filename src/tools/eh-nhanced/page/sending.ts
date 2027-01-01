// How a sending of a torrent is asked for in the page and how it is said, the
// same on a gallery's torrents page, in the pop-up, in the search's list and
// on a gallery's page. What each sending says last is held in one place
// (`Sendings`), which every part that shows it draws from: a sending that was
// begun in the pop-up goes on once that is closed, and the row, or the
// gallery's page, says what came of it.
import { h } from "@/page/h";
import { isGid, isToken } from "../gdata";
import { askSendTorrent } from "../messages";
import { isTorrentAddress, type TorrentAsk } from "../torrent";

/** How a sending is asked for: `askSendTorrent` of the messages, which a test puts a stand-in in place of. */
export type Send = (
  ask: TorrentAsk,
  onStep: (words: string) => void,
) => Promise<string>;

/** What is said: a step under way, or how it ended. */
export type Said = { words: string; end?: "done" | "error" };

/** What the sendings of one gallery say last, by the torrent's address, which is shown nowhere. */
export type Sendings = {
  of: (key: string) => Said | undefined;
  all: () => Said[];
  /** Say `said` of `key`, in place of what was said of it, or nothing any more. */
  say: (key: string, said: Said | null) => void;
  /** Say nothing any more of what has ended. */
  forgetEnded: () => void;
  /** Hear of each change, until what it gives back is called. */
  onChange: (listener: () => void) => () => void;
};

export function createSendings(): Sendings {
  const last = new Map<string, Said>();
  const listeners = new Set<() => void>();
  const changed = () => {
    for (const listener of listeners) listener();
  };
  return {
    of: (key) => last.get(key),
    all: () => [...last.values()],
    forgetEnded: () => {
      for (const [key, said] of last) if (said.end) last.delete(key);
      changed();
    },
    say: (key, said) => {
      // What was said last stands last.
      last.delete(key);
      if (said) last.set(key, said);
      changed();
    },
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** What an error says. */
export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** Send a torrent, unless it is being sent already, and have `sendings` say each step and how it ended. */
export async function sendAs(
  sendings: Sendings,
  ask: TorrentAsk,
  send: Send = askSendTorrent,
): Promise<void> {
  if (isUnderWay(sendings.of(ask.url))) return;
  const refused = refusalOf(ask.url, ask.gid, ask.token);
  if (refused) {
    sendings.say(ask.url, { words: refused, end: "error" });
    return;
  }
  // Under way from here on, whatever the first step is.
  sendings.say(ask.url, { words: "" });
  try {
    const done = await send(ask, (words) => sendings.say(ask.url, { words }));
    sendings.say(ask.url, { words: done, end: "done" });
  } catch (error) {
    sendings.say(ask.url, { words: messageOf(error), end: "error" });
  }
}

/** Whether `said` is a step under way. */
const isUnderWay = (said: Said | undefined): boolean => !!said && !said.end;

/** What is said, as it is drawn: a step slanted, and how it ended upright. */
const classOf = (said: Said | undefined): string =>
  `nexh-tr-status${said?.end ? ` ${said.end}` : ""}`;

/**
 * What all of a gallery's sendings say, one beside or below the other, for
 * the row or the page that the pop-up was opened from. `onSaid` is called
 * once it is drawn.
 */
export function allSaid(
  sendings: Sendings,
  className: string,
  onSaid?: () => void,
): HTMLElement {
  const place = h("div", { class: className, role: "status" });
  sendings.onChange(() => {
    place.replaceChildren(
      ...sendings
        .all()
        .filter(({ words }) => words)
        .map((said) => h("div", { class: classOf(said), text: said.words })),
    );
    onSaid?.();
  });
  return place;
}

/**
 * Have `button` send the torrent, and give the line that says how it goes.
 * While it is under way the button is off (`aria-disabled`, which keeps the
 * focus where it is, as Firefox hands no key of a disabled button on).
 */
export function torrentLine(
  button: HTMLElement,
  ask: TorrentAsk,
  sendings: Sendings,
  send?: Send,
): { line: HTMLElement; stop: () => void } {
  const line = h("div", { role: "status" });
  const draw = () => {
    const said = sendings.of(ask.url);
    button.setAttribute("aria-disabled", String(isUnderWay(said)));
    line.textContent = said?.words ?? "";
    line.className = classOf(said);
  };
  button.addEventListener("click", () => void sendAs(sendings, ask, send));
  draw();
  return { line, stop: sendings.onChange(draw) };
}

/**
 * Why a torrent is not asked for, where the background script's listener
 * would refuse the message: it takes only an address of the form the sites'
 * torrents have (`isTorrentAddress`), and would close the port without a
 * word. Whether the torrent is the gallery's, the background script finds out
 * and says. Where the sites come to write a link otherwise, the line says
 * where it goes, so that it can be told (#130).
 */
export function refusalOf(url: string, gid: string, token: string): string | null {
  if (!isGid(gid) || !isToken(token))
    return "Not sent: the page's address does not name a gallery as the site writes one.";
  if (isTorrentAddress(url)) return null;
  let goes: string;
  try {
    // Its host and the first step of its path, and nothing of the rest,
    // which may hold the account's own key.
    const { host, pathname, search } = new URL(url);
    const [first = "", ...rest] = pathname.split("/").filter(Boolean);
    goes = `${host}/${first}${rest.length ? "/…" : ""}${search ? "?…" : ""}`;
  } catch {
    goes = "an address that could not be read";
  }
  return `Not sent: the extension sends only a torrent of ehtracker.org/get/ or exhentai.org/torrent/, and this link goes to ${goes}.`;
}
