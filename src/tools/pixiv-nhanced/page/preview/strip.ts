// The strip of a work's images at the right of the stage, running down as
// the keys do: small thumbnails, the shown one marked and kept in sight, and
// a click goes to one. A work may have 200 images: the strip scrolls by
// itself, and the browser loads each thumbnail as it comes into sight.
import { h } from "@/page/h";
import type { Picture } from "./work";

export type Strip = {
  element: HTMLElement;
  /** Show the images of a work, as far as they are known, with the one at `at` marked. */
  render(work: {
    id: string;
    count: number;
    pictures: readonly Picture[] | undefined;
    at: number;
  }): void;
  hide(): void;
};

export function createStrip(pick: (at: number) => void): Strip {
  const element = h("div", {
    class: "pnx-lb-strip",
    role: "group",
    "aria-label": "Images",
    hidden: true,
  });
  let items: HTMLButtonElement[] = [];
  let shown: { id: string; at: number } | null = null;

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
    element.replaceChildren(...items);
    element.scrollTop = 0;
    shown = { id, at: -1 };
  };

  const hide = () => {
    if (element.hidden) return;
    element.hidden = true;
    element.replaceChildren();
    items = [];
    shown = null;
  };

  return {
    element,
    render({ id, count, pictures, at }) {
      if (count < 2) {
        hide();
        return;
      }
      element.hidden = false;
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
        element.scrollTop =
          item.offsetTop - (element.clientHeight - item.offsetHeight) / 2;
    },
    hide,
  };
}
