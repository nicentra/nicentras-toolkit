// The preview's keys, as the user script has them, and the rule for every
// other key while the preview is open: it is kept from the site's own
// shortcuts (Danbooru's ← and → turn its pages, its Q goes to the search),
// so that nothing happens behind the preview.

/** What a key does in the preview. */
export type KeyAction =
  | "previous"
  | "next"
  | "escape"
  | "tags"
  | "close"
  | "openPost"
  | "playPause"
  | "favorite"
  | "upvote"
  | "downvote"
  | "sound";

/** Each key the preview takes, by `KeyboardEvent.key`, a letter in lower case. */
export const KEYS: Readonly<Record<string, KeyAction>> = {
  ArrowLeft: "previous",
  ArrowRight: "next",
  Escape: "escape",
  t: "tags",
  ArrowDown: "close",
  Enter: "openPost",
  " ": "playPause",
  f: "favorite",
  w: "upvote",
  s: "downvote",
  m: "sound",
};

/**
 * What becomes of a key pressed while the preview is open: left to the
 * browser (`pass`: a chord, Tab, and Enter or Space on a control of the
 * preview, which they press); or kept from the page, and what the preview
 * does with it, if anything.
 */
export function keyAction(
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">,
  onControl: boolean,
): "pass" | { action: KeyAction | null } {
  if (event.ctrlKey || event.metaKey || event.altKey || event.key === "Tab")
    return "pass";
  if (onControl && (event.key === "Enter" || event.key === " ")) return "pass";
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  return { action: Object.hasOwn(KEYS, key) ? (KEYS[key] ?? null) : null };
}
