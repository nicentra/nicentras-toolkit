// The preview's keys: the user script's, and A, D and E of the extension's
// own (#106), so that the left hand alone goes from post to post, votes and
// shares, and C, the card of the artist (#110), and R, the picture's text (#111). And the rule for every other key while the preview is open: it is
// kept from the site's own shortcuts (Danbooru's ← and → turn its pages, its
// Q goes to the search), so that nothing happens behind the preview.
import { takeKey } from "@/page/keys";

/** What a key does in the preview. */
export type KeyAction =
  | "previous"
  | "next"
  | "escape"
  | "tags"
  | "artist"
  | "text"
  | "close"
  | "openPost"
  | "playPause"
  | "favorite"
  | "upvote"
  | "downvote"
  | "sound"
  | "share";

/** Each key the preview takes, by `KeyboardEvent.key`, a letter in lower case. */
export const KEYS: Readonly<Record<string, KeyAction>> = {
  ArrowLeft: "previous",
  ArrowRight: "next",
  a: "previous",
  d: "next",
  Escape: "escape",
  t: "tags",
  c: "artist",
  r: "text",
  ArrowDown: "close",
  Enter: "openPost",
  " ": "playPause",
  f: "favorite",
  w: "upvote",
  s: "downvote",
  m: "sound",
  e: "share",
};

/** What becomes of a key pressed while the preview is open (`takeKey` of `src/page/keys.ts`). */
export const keyAction = (
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">,
  onControl: boolean,
) => takeKey(KEYS, event, onControl);
