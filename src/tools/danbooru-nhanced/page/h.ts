// How the tool's parts in Danbooru's page are built: the user script's `h()`
// and lucide's icons, which every tool's part in a site's page is built from
// (`src/page/h.ts`), with the tool's own classes on its icons and its icon
// buttons.
import type { IconNode } from "lucide";
import { h, iconElement } from "@/page/h";

export { type Child, debounce, h, type Props } from "@/page/h";

/** An icon of lucide's, in the size of the text it stands in. It says nothing to a screen reader. */
export function icon(node: IconNode): SVGElement {
  return iconElement(node, "dbx-icon");
}

/** A button of an icon alone, named by `label` and with it as its tip. */
export function iconButton(
  node: IconNode,
  label: string,
  onClick: () => void,
  extraClass = "",
): HTMLButtonElement {
  return h(
    "button",
    {
      type: "button",
      class: `dbx-icon-btn ${extraClass}`.trim(),
      title: label,
      "aria-label": label,
      on: { click: onClick },
    },
    icon(node),
  );
}
