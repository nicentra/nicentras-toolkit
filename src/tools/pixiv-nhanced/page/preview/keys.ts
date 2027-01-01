// The preview's keys, one table: what each does, by `KeyboardEvent.key` (a
// letter in lower case). Works go sideways, a work's images up and down,
// with the arrows or with W, A, S and D, so that the left hand alone goes
// through everything and shares (E, #106).
// While the preview is open, every key is its own (`takeKey` of `src/page`),
// so that pixiv's shortcuts do nothing behind it.
import { takeKey } from "@/page/keys";

/** What a key does in the preview. */
export type Action =
  | "previousWork"
  | "nextWork"
  | "previousImage"
  | "nextImage"
  | "escape"
  | "tags"
  | "open"
  | "playPause"
  | "bookmark"
  | "share";

const KEYS: Readonly<Record<string, Action>> = {
  ArrowLeft: "previousWork",
  ArrowRight: "nextWork",
  ArrowUp: "previousImage",
  ArrowDown: "nextImage",
  a: "previousWork",
  d: "nextWork",
  w: "previousImage",
  s: "nextImage",
  Escape: "escape",
  t: "tags",
  Enter: "open",
  " ": "playPause",
  f: "bookmark",
  e: "share",
};

/** What becomes of a key pressed while the preview is open. */
export const keyAction = (
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">,
  onControl: boolean,
) => takeKey(KEYS, event, onControl);
