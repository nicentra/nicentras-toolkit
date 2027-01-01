// The tool's toast on pixiv: what came of a click, for a moment at the foot
// of the page, in pixiv's look (its blue, its white words, its round
// corners). It is the tool's own, drawn with `h()`, and no toast of
// pixiv's: one live region, kept in the page, whose words are said as they
// come; and, for the preview over pixiv's lists, one for each thing under
// way (`stepToast`).
import { h } from "@/page/h";

/** How long the words stay, in ms: long enough to read a sentence or three. */
const SHOWN = 6_000;

let region: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Say `words` in the toast, in place of what it said. */
export function say(words: string): void {
  if (!region?.isConnected) {
    region = h("div", { class: "pnx-toast", role: "status", "aria-live": "polite" });
    document.body.append(region);
  }
  const shown = region;
  shown.textContent = words;
  shown.classList.add("pnx-show");
  clearTimeout(timer);
  timer = setTimeout(() => shown.classList.remove("pnx-show"), SHOWN);
}

/** What is said of something that takes its time: each step of it, then how it ended. */
export type StepToast = {
  step: (words: string) => void;
  /** How it ended, which stays for a while. */
  end: (words: string) => void;
};

/**
 * A toast of its own for one thing under way, as a share from the preview
 * (#95). Those that are up at once stand one above the other (`.pnx-toasts`),
 * the newest at the foot, so that none hides what another says.
 */
export function stepToast(): StepToast {
  const toast = h("div", { class: "pnx-toast", role: "status", "aria-live": "polite" });
  const show = (words: string) => {
    toast.textContent = words;
    if (toast.isConnected) return;
    let stack = document.querySelector(".pnx-toasts");
    if (!stack) {
      stack = h("div", { class: "pnx-toasts" });
      document.body.append(stack);
    }
    stack.append(toast);
    requestAnimationFrame(() => toast.classList.add("pnx-show"));
  };
  return {
    step: show,
    end(words) {
      show(words);
      setTimeout(() => {
        const stack = toast.parentElement;
        toast.remove();
        if (stack && !stack.childElementCount) stack.remove();
      }, SHOWN);
    },
  };
}
