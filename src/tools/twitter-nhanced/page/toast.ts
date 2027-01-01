// The tool's toast on X: each step of what a click began, and what came of
// it, for a moment at the foot of the page, in X's look: its accent and its
// font, and a dark ground with a line of X's red where something was not
// done. It is the tool's own, drawn with `h()`, and no toast of X's: one live
// region, kept in the page, whose words are said as they come.
import { h } from "@/page/h";
import { stayOf } from "@/page/toast";
import { takeAccent } from "./accent";

let region: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function show(words: string, failed: boolean): HTMLElement {
  if (!region?.isConnected) {
    region = h("div", { class: "tnx-toast", role: "status", "aria-live": "polite" });
    document.body.append(region);
  }
  clearTimeout(timer);
  takeAccent(document);
  region.textContent = words;
  region.classList.toggle("tnx-failed", failed);
  region.classList.add("tnx-show");
  return region;
}

/** Say a step that is under way, in place of what the toast said, until the next words. */
export function sayStep(words: string): void {
  show(words, false);
}

/**
 * Say how it ended, in place of what the toast said, for as long as it takes
 * to read: `failed` where something was not done.
 */
export function say(words: string, { failed = false } = {}): void {
  const shown = show(words, failed);
  timer = setTimeout(() => shown.classList.remove("tnx-show"), stayOf(words, failed));
}
