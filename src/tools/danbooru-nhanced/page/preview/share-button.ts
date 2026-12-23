// The preview's share button (#76), right after "Copy source link", shown
// wherever that is: a click copies a link to the post's source at once, in
// the click, as the clipboard wants it, then has the background script share
// it where it is, on X (liked, reposted, the poster followed, by Twitter
// nHanced) or on pixiv (bookmarked, the artist followed). A source elsewhere
// is copied, and that is all.
//
// It is pressed once a share went through, until one was taken back: the
// page's memory of what it did for each post, as the preview cannot know
// whether a post is liked on X without asking X, which it does only on a
// click. A click on a pressed button takes the share back, and copies
// nothing.
import { SHARE_ICON } from "../../../twitter-nhanced/icon";
import type { LinkHost } from "../../../twitter-nhanced/link";
import { askShare } from "../../messages";
import type { ShareAsk, ShareEnd } from "../../share";
import { shareLink, type SourceKind, sourceKind } from "../../source";
import { h, icon } from "../h";
import { stepToast } from "../overlays";
import { type Post, sourceUrl } from "./post";

/** What a click on the button does, for the source it has, for its name and its tip. */
export function shareLabel(kind: SourceKind, pressed: boolean): string {
  if (kind.kind === "x")
    return pressed
      ? "Take back the like and the retweet on Twitter"
      : "Copy the link, like and retweet on Twitter";
  if (kind.kind === "pixiv")
    return pressed
      ? "Take back the bookmark on pixiv"
      : "Copy the link and bookmark on pixiv";
  return "Copy the link";
}

export type ShareButton = {
  button: HTMLButtonElement;
  /** Show the button for the post shown, as its source is. */
  render(post: Post | undefined): void;
};

export function createShareButton({
  linkHost,
  ask = askShare,
  copy = (text) => navigator.clipboard.writeText(text),
}: {
  /** Twitter nHanced's address of a link to X, as it is now. */
  linkHost: () => LinkHost;
  /** Ask the background script to share: its port, or a test's. */
  ask?: (share: ShareAsk, onStep: (words: string) => void) => Promise<ShareEnd>;
  /** Put the link on the clipboard: the browser's, or a test's. */
  copy?: (text: string) => Promise<void>;
}): ShareButton {
  /** The posts shared from this page, until taken back. */
  const shared = new Set<number>();
  const busy = new Set<number>();
  let shown: Post | undefined;

  const button = h("button", {
    type: "button",
    class: "dbx-lb-btn dbx-lb-share",
    "aria-pressed": "false",
    on: { click: () => void clicked() },
  });
  button.append(icon(SHARE_ICON));

  function render(post: Post | undefined) {
    shown = post;
    const copied = sourceUrl(post);
    button.hidden = !post || !copied;
    if (!post) return;
    const pressed = shared.has(post.id);
    const words = shareLabel(sourceKind(post), pressed);
    button.setAttribute("aria-pressed", String(pressed));
    button.setAttribute("aria-label", words);
    button.title = words;
    if (busy.has(post.id)) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
  }

  async function clicked() {
    const post = shown;
    const copied = sourceUrl(post);
    if (!post || !copied || busy.has(post.id)) return;
    const kind = sourceKind(post);
    const undo = shared.has(post.id);
    // At once, in the click: the clipboard takes it only while the click counts.
    const copying = undo ? null : copy(shareLink(kind, linkHost(), copied));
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
        if (end.shared) shared.add(post.id);
        else shared.delete(post.id);
        said.end(end.words);
      } catch (error) {
        said.end(error instanceof Error ? error.message : String(error), "error");
      }
    } finally {
      busy.delete(post.id);
      render(shown);
    }
  }

  return { button, render };
}
