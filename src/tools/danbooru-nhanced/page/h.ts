// How the tool's parts in Danbooru's page are built: the user script's `h()`,
// typed, which makes an element from its attributes and its children and
// never writes HTML from a string, and lucide's icons, as the extension's
// pages have them.
import { createElement, type IconNode } from "lucide";

type Events = {
  [K in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[K]) => void;
};

/** What an element is made with. */
export type Props = {
  class?: string;
  /** Its text, in place of children. */
  text?: string;
  dataset?: Record<string, string>;
  /** What it listens for, by the event's name. */
  on?: Events;
  // Set as the element's properties, not as attributes.
  value?: string;
  checked?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  // Attributes: one that is undefined is left out.
  id?: string;
  type?: string;
  title?: string;
  role?: string;
  href?: string;
  target?: string;
  rel?: string;
  alt?: string;
  tabindex?: string;
  placeholder?: string;
  [aria: `aria-${string}`]: string | undefined;
};

export type Child = Node | string | null | undefined | false;

/** An element: `h("button", { type: "button", on: { click } }, [icon(X), "Close"])`. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  children: Child | readonly Child[] = [],
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  const { class: className, text, dataset, on, ...rest } = props;
  const { value, checked, disabled, hidden, ...attributes } = rest;
  if (className !== undefined) element.className = className;
  if (text !== undefined) element.textContent = text;
  if (dataset) Object.assign(element.dataset, dataset);
  for (const [name, listener] of Object.entries(on ?? {}))
    element.addEventListener(name, listener as EventListener);
  for (const [name, property] of Object.entries({ value, checked, disabled, hidden }))
    if (property !== undefined) Object.assign(element, { [name]: property });
  for (const [name, attribute] of Object.entries(attributes))
    if (attribute !== undefined) element.setAttribute(name, attribute);
  for (const child of ([] as Child[]).concat(children)) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child);
  }
  return element;
}

/** An icon of lucide's, in the size of the text it stands in. It says nothing to a screen reader. */
export function icon(node: IconNode): SVGElement {
  return createElement(node, { class: "dbx-icon", "aria-hidden": "true" });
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

/** `fn`, called once `wait` ms have passed since it was last asked for. */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, wait: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: A) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}
