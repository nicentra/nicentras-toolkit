// The preview's share button (#76), right after "Copy source link", shown
// wherever that is: a click copies a link to the post's source at once, in
// the click, as the clipboard wants it, then has the background script share
// it where it is, on X (liked, reposted, the poster followed, by Twitter
// nHanced) or on pixiv (bookmarked, the artist followed). A source elsewhere
// is copied, and that is all.
//
// Right before it, the badge of the source's site (#81, `source-badge.ts`).
//
// It is pressed where the post is shared already, and a click then takes
// the share back, and copies nothing. On Twitter that is what Twitter
// nHanced saw of the post in this browser (`getSeen` and `watchSeen` of its
// `seen.ts`): liked and retweeted, however that came about, by hand, by its
// button or by a share from here, whose tab it sees as well. The preview
// hears of each change of it for the post it shows, and reads it again once
// a share of its own ended, which Twitter nHanced writes down before it
// answers. On pixiv it is whether pixiv says the work is bookmarked, which
// the background script asks with Pixiv nHanced (`askBookmarked`), once the
// post has been shown a moment (`BOOKMARK_DELAY`), so that going from post
// to post asks pixiv nothing; the answer is kept for the page's life, by
// the work. A share or its undo from here that did what was asked puts that
// in its place; after one that did not, pixiv is asked again.
import { SHARE_ICON } from "../../../twitter-nhanced/icon";
import { getSeen, type Seen, watchSeen } from "../../../twitter-nhanced/seen";
import { askBookmarked, askShare } from "../../messages";
import type { ShareAsk, ShareEnd } from "../../share";
import {
  type Follows,
  type LinkHosts,
  shareLink,
  type SourceKind,
  sourceKind,
} from "../../source";
import { h, icon } from "../h";
import { stepToast } from "../overlays";
import { type Post, sourceUrl } from "./post";
import { createSourceBadge } from "./source-badge";

/**
 * What a click on the button does, and E, for the source it has, for its
 * name and its tip: the follow is among it where the tool that shares there follows.
 */
export function shareLabel(
  kind: SourceKind,
  pressed: boolean,
  follows: Follows,
): string {
  if (kind.kind === "x") {
    if (pressed) return "Take back the like and the retweet on Twitter";
    return follows.x
      ? "Copy the link, like, retweet and follow the poster on Twitter"
      : "Copy the link, like and retweet on Twitter";
  }
  if (kind.kind === "pixiv") {
    if (pressed) return "Take back the bookmark on pixiv";
    return follows.pixiv
      ? "Copy the link, bookmark and follow the artist on pixiv"
      : "Copy the link and bookmark on pixiv";
  }
  return "Copy the link";
}

export type ShareButton = {
  button: HTMLButtonElement;
  /** The badge of the source's site, which stands right before the button. */
  badge: HTMLElement;
  /** Show the button and the badge for the post shown, as its source is. */
  render(post: Post | undefined): void;
  /** Show them again for the same post: what a share does has changed. */
  refresh(): void;
};

/** What the preview reads of Twitter nHanced's record: a post's entry, and its changes. */
export type SeenRecord = {
  get: (id: string) => Promise<Seen | null>;
  watch: (id: string, heard: (seen: Seen | null) => void) => () => void;
};

/** The post on Twitter the preview shows, and what was seen of it: undefined while it is read. */
type Watched = { id: string; seen: Seen | null | undefined; stop: () => void };

/**
 * How long a post whose source is on pixiv is shown before pixiv is asked
 * whether the work is bookmarked, in ms: a post gone past asks nothing.
 */
export const BOOKMARK_DELAY = 300;

export function createShareButton({
  linkHosts,
  follows,
  ask = askShare,
  copy = (text) => navigator.clipboard.writeText(text),
  seen = { get: getSeen, watch: watchSeen },
  bookmarked = askBookmarked,
  delay = BOOKMARK_DELAY,
}: {
  /** Twitter nHanced's and Pixiv nHanced's addresses of a link, as they are now. */
  linkHosts: () => LinkHosts;
  /** Whether each of them follows as it shares, as they are now. */
  follows: () => Follows;
  /** Ask the background script to share: its port, or a test's. */
  ask?: (share: ShareAsk, onStep: (words: string) => void) => Promise<ShareEnd>;
  /** Put the link on the clipboard: the browser's, or a test's. */
  copy?: (text: string) => Promise<void>;
  /** Twitter nHanced's record of the posts it saw liked or retweeted. */
  seen?: SeenRecord;
  /** Ask whether a work is bookmarked on pixiv: the background script, or a test's. */
  bookmarked?: (work: number) => Promise<boolean | null>;
  /** How long a post is shown before pixiv is asked, in ms. */
  delay?: number;
}): ShareButton {
  /**
   * Whether pixiv says each work is bookmarked, for the page's life: as asked
   * (null where it could not tell), or as a share or its undo from here left
   * it. A work not in it is asked of as its post is shown.
   */
  const bookmarks = new Map<number, boolean | null>();
  /** The works pixiv is being asked of. */
  const asking = new Set<number>();
  /** The work that pixiv is asked of once its post has been shown `delay`. */
  let waiting: { id: number; timer: ReturnType<typeof setTimeout> } | null = null;
  const busy = new Set<number>();
  let shown: Post | undefined;
  let watched: Watched | null = null;

  const button = h("button", {
    type: "button",
    class: "dbx-lb-btn dbx-lb-share",
    "aria-pressed": "false",
    on: { click: () => void clicked() },
  });
  button.append(icon(SHARE_ICON));
  const badge = createSourceBadge();

  /** Hear of what was seen of the post on Twitter the preview shows, and of no other. */
  function follow(kind: SourceKind) {
    const id = kind.kind === "x" ? kind.id : null;
    if (watched?.id === id) return;
    watched?.stop();
    watched = null;
    if (id === null) return;
    const now: Watched = {
      id,
      seen: undefined,
      stop: () => undefined,
    };
    watched = now;
    let heard = false;
    now.stop = seen.watch(id, (value) => {
      heard = true;
      now.seen = value;
      if (watched === now) render(shown);
    });
    seen.get(id).then(
      (value) => {
        if (heard || watched !== now) return;
        now.seen = value;
        render(shown);
      },
      () => undefined,
    );
  }

  /** Ask pixiv of the work a source names once its post has been shown `delay`, and of no other. */
  function askLater(kind: SourceKind | null) {
    const id =
      kind?.kind === "pixiv" && !bookmarks.has(kind.id) && !asking.has(kind.id)
        ? kind.id
        : null;
    if (waiting?.id === id) return;
    if (waiting) clearTimeout(waiting.timer);
    waiting = null;
    if (id === null) return;
    waiting = {
      id,
      timer: setTimeout(() => {
        waiting = null;
        asking.add(id);
        void bookmarked(id)
          .catch(() => null)
          .then((answer) => {
            asking.delete(id);
            // A share or its undo ended meanwhile: what came of it is newer.
            if (!bookmarks.has(id)) bookmarks.set(id, answer);
            render(shown);
          });
      }, delay),
    };
  }

  /** What was seen on Twitter of the post of a source there, as far as it is read. */
  const seenOf = (kind: SourceKind) =>
    kind.kind === "x" && watched?.id === kind.id ? watched.seen : undefined;

  /** Whether the post is shared already: seen liked and retweeted on Twitter, or bookmarked on pixiv. */
  function isShared(kind: SourceKind): boolean {
    if (kind.kind === "x") {
      const now = seenOf(kind);
      return !!now?.liked && now.retweeted;
    }
    return kind.kind === "pixiv" && bookmarks.get(kind.id) === true;
  }

  function render(post: Post | undefined) {
    shown = post;
    const copied = sourceUrl(post);
    button.hidden = !post || !copied;
    if (!post) {
      badge.element.hidden = true;
      askLater(null);
      return;
    }
    const kind = sourceKind(post);
    follow(kind);
    askLater(button.hidden ? null : kind);
    badge.render(kind, {
      seen: seenOf(kind),
      bookmarked: kind.kind === "pixiv" ? bookmarks.get(kind.id) : undefined,
    });
    if (button.hidden) badge.element.hidden = true;
    const pressed = isShared(kind);
    // With its key at the end, as the bar's other buttons have theirs.
    const words = `${shareLabel(kind, pressed, follows())} (E)`;
    button.setAttribute("aria-pressed", String(pressed));
    button.setAttribute("aria-label", words);
    button.title = words;
    if (busy.has(post.id)) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
  }

  /** Read again what was seen of a post on Twitter: a share of its own ended. */
  async function readAgain(id: string) {
    const value = await seen.get(id).catch(() => undefined);
    if (value !== undefined && watched?.id === id) watched.seen = value;
  }

  async function clicked() {
    const post = shown;
    const copied = sourceUrl(post);
    if (!post || !copied || busy.has(post.id)) return;
    const kind = sourceKind(post);
    const undo = isShared(kind);
    // At once, in the click: the clipboard takes it only while the click counts.
    const copying = undo ? null : copy(shareLink(kind, linkHosts(), copied));
    const said = stepToast();
    busy.add(post.id);
    render(shown);
    try {
      if (copying) {
        try {
          await copying;
        } catch {
          said.end("The link could not be copied, so nothing else was done.", "error");
          return;
        }
      }
      if (kind.kind === "other") {
        said.end("Copied the link.");
        return;
      }
      try {
        const end = await ask({ post: post.id, undo }, (words) => said.step(words));
        if (kind.kind === "x") await readAgain(kind.id);
        else if (end.shared !== undo) bookmarks.set(kind.id, end.shared);
        // Signed out, or not in time: what came of it does not say what is so.
        else bookmarks.delete(kind.id);
        said.end(end.words, end.fellShort ? "error" : "info");
      } catch (error) {
        if (kind.kind === "x") await readAgain(kind.id);
        else bookmarks.delete(kind.id);
        said.end(error instanceof Error ? error.message : String(error), "error");
      }
    } finally {
      busy.delete(post.id);
      render(shown);
    }
  }

  return { button, badge: badge.element, render, refresh: () => render(shown) };
}
