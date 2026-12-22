// The tool's toast on X: what came of a click, for a moment at the foot of
// the page, in X's look (its blue, its white words, its corners). It is the
// tool's own, drawn with `h()`, and no toast of X's: one live region, kept
// in the page, whose words are said as they come.
import { h } from "@/page/h";

/** How long the words stay, in ms: long enough to read a sentence or three. */
const SHOWN = 6_000;

let region: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Say `words` in the toast, in place of what it said. */
export function say(words: string): void {
  if (!region?.isConnected) {
    region = h("div", { class: "tnx-toast", role: "status", "aria-live": "polite" });
    document.body.append(region);
  }
  const shown = region;
  shown.textContent = words;
  shown.classList.add("tnx-show");
  clearTimeout(timer);
  timer = setTimeout(() => shown.classList.remove("tnx-show"), SHOWN);
}
