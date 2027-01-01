// The strip of a work's images at the right of the stage, running down as
// the keys do: small thumbnails, the shown one marked and kept in sight, and
// a click goes to one; and at its ends an arrow up and an arrow down, which
// do what ↑ and ↓ do and say so, past the first and the last image too. A
// work may have 200 images: the thumbnails scroll between the arrows, and the
// browser loads each as it comes into sight.
import { ChevronDown, ChevronUp } from "lucide";
import { h } from "@/page/h";
import { icon } from "./bar";
import type { Picture } from "./work";

export type Strip = {
  /** The thumbnails and their arrows. */
  element: HTMLElement;
  /** Show the images of a work, as far as they are known, with the one at `at` marked. */
  render(work: {
    id: string;
    count: number;
    pictures: readonly Picture[] | undefined;
    at: number;
    /** What the arrows go to, as their tips say it: null where there is nothing. */
    up: string | null;
    down: string | null;
  }): void;
  hide(): void;
};

export function createStrip({
  pick,
  step,
}: {
  /** Go to an image. */
  pick: (at: number) => void;
  /** Do what ↓ (1) or ↑ (−1) does: `event` is the click on its arrow. */
  step: (by: 1 | -1, event: MouseEvent) => void;
}): Strip {
  const arrow = (by: 1 | -1) =>
    h(
      "button",
      {
        type: "button",
        class: "pnx-lb-step",
        on: { click: (event) => step(by, event) },
      },
      icon(by === 1 ? ChevronDown : ChevronUp),
    );
  const upward = arrow(-1);
  const downward = arrow(1);
  const scroller = h("div", {
    class: "pnx-lb-strip",
    role: "group",
    "aria-label": "Images",
  });
  const element = h("div", { class: "pnx-lb-side", hidden: true }, [
    upward,
    scroller,
    downward,
  ]);
  let items: HTMLButtonElement[] = [];
  let shown: { id: string; at: number } | null = null;

  const say = (button: HTMLElement, words: string | null) => {
    button.hidden = !words;
    button.title = words ?? "";
    button.setAttribute("aria-label", words ?? "");
  };

  const build = (id: string, count: number) => {
    items = Array.from({ length: count }, (_, at) => {
      const image = h("img", { alt: "" });
      // Before its address is set: it waits until it is near the strip's window.
      image.loading = "lazy";
      image.decoding = "async";
      return h(
        "button",
        {
          type: "button",
          class: "pnx-lb-thumb",
          title: `Image ${at + 1}`,
          "aria-label": `Image ${at + 1}`,
          on: { click: () => pick(at) },
        },
        image,
      );
    });
    scroller.replaceChildren(...items);
    scroller.scrollTop = 0;
    shown = { id, at: -1 };
  };

  const hide = () => {
    if (element.hidden) return;
    element.hidden = true;
    scroller.replaceChildren();
    items = [];
    shown = null;
  };

  return {
    element,
    render({ id, count, pictures, at, up, down }) {
      if (count < 2) {
        hide();
        return;
      }
      element.hidden = false;
      say(upward, up);
      say(downward, down);
      if (shown?.id !== id || items.length !== count) build(id, count);
      for (const [index, item] of items.entries()) {
        const image = item.firstElementChild as HTMLImageElement;
        const address = pictures?.[index]?.thumb;
        if (address && image.getAttribute("src") !== address) image.src = address;
      }
      if (shown?.at === at) return;
      for (const [index, item] of items.entries()) {
        if (index === at) item.setAttribute("aria-current", "true");
        else item.removeAttribute("aria-current");
        // Tab goes to the shown one, and on to the bar: not through them all.
        item.tabIndex = index === at ? 0 : -1;
      }
      shown = { id, at };
      const item = items[at];
      if (item)
        scroller.scrollTop =
          item.offsetTop - (scroller.clientHeight - item.offsetHeight) / 2;
    },
    hide,
  };
}
