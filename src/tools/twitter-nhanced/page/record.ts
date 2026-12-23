// What the page writes down of the posts it shows (#81, `seen.ts`): a post's
// own bar, as the share buttons read it whenever Twitter draws a post or
// turns one of its buttons (`installShareButtons`), liked where Twitter's
// like is `unlike` and retweeted where its retweet is `unretweet`. A post it
// quotes has no bar of its own, and is not written down. Signed out, nothing
// is.
import type { Recorder } from "../seen";
import { buttonOf, isPressed, isSignedOut, ownStatus } from "./x";

/** Note what the post `article`'s own bar shows now, where it shows both buttons. */
export function noteBar(recorder: Recorder, article: Element): void {
  if (isSignedOut(article.ownerDocument)) return;
  const id = ownStatus(article)?.id;
  const like = buttonOf(article, "like");
  const retweet = buttonOf(article, "retweet");
  if (!id || !like || !retweet) return;
  recorder.note(id, { liked: isPressed(like), retweeted: isPressed(retweet) });
}
