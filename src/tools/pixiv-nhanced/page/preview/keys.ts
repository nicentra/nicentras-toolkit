// The preview's keys, one table: what each does, by `KeyboardEvent.key` (a
// letter in lower case). Works go sideways, a work's images up and down.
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
  | "bookmark";

const KEYS: Readonly<Record<string, Action>> = {
  ArrowLeft: "previousWork",
  ArrowRight: "nextWork",
  ArrowUp: "previousImage",
  ArrowDown: "nextImage",
  Escape: "escape",
  t: "tags",
  Enter: "open",
  " ": "playPause",
  f: "bookmark",
};

/** What becomes of a key pressed while the preview is open. */
export const keyAction = (
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">,
  onControl: boolean,
) => takeKey(KEYS, event, onControl);
