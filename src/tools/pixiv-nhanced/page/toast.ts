// The tool's toast on pixiv: each step of what a click began, and what came
// of it, for a moment at the foot of the page, in pixiv's look: its blue, its
// white words, its round corners, and a dark ground with a line of its red
// where something was not done. It is the tool's own, drawn with `h()`, and
// no toast of pixiv's: one live region, kept in the page, whose words are
// said as they come; and, for the preview over pixiv's lists, one for each
// thing under way (`stepToast`).
import { h } from "@/page/h";
import { stayOf } from "@/page/toast";

/** The look of a toast that says what was not done. */
const FAILED = "pnx-failed";

let region: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function show(words: string, failed: boolean): HTMLElement {
  if (!region?.isConnected) {
    region = h("div", { class: "pnx-toast", role: "status", "aria-live": "polite" });
    document.body.append(region);
  }
  clearTimeout(timer);
  region.textContent = words;
  region.classList.toggle(FAILED, failed);
  region.classList.add("pnx-show");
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
  timer = setTimeout(() => shown.classList.remove("pnx-show"), stayOf(words, failed));
}

/** What is said of something that takes its time: each step of it, then how it ended. */
export type StepToast = {
  step: (words: string) => void;
  /** How it ended, which stays for a while: `failed` where something was not done. */
  end: (words: string, how?: { failed?: boolean }) => void;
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
    end(words, { failed = false } = {}) {
      toast.classList.toggle(FAILED, failed);
      show(words);
      setTimeout(
        () => {
          const stack = toast.parentElement;
          toast.remove();
          if (stack && !stack.childElementCount) stack.remove();
        },
        stayOf(words, failed),
      );
    },
  };
}
