// Firefox's `menus`, which `fakeBrowser` lacks: the items the code made, one
// with an id that is there already refused as Firefox refuses it
// (`runtime.lastError`, for as long as the callback runs), an item chosen
// (`choose`), and the element a menu was opened on, which a test says.
import { vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import type { Clicked, FirefoxMenus, PageMenus } from "../tools/twitter-nhanced/menus";

type Item = Parameters<FirefoxMenus["create"]>[0];
type Heard = Parameters<FirefoxMenus["onClicked"]["addListener"]>[0];

const items = new Map<string, Item>();
const listeners = new Set<Heard>();

/** Run `made` as Firefox does where the item was refused: the reason is there while it runs. */
function refused(message: string, made: () => void) {
  const error = vi
    .spyOn(fakeBrowser.runtime, "lastError", "get")
    .mockReturnValue({ message });
  made();
  error.mockRestore();
}

export const fakeMenus = {
  create(item: Item, made: () => void) {
    const id = item.id ?? "";
    if (items.has(id))
      refused(`The menu id ${id} already exists in menus.create.`, made);
    else {
      items.set(id, item);
      made();
    }
    return id;
  },
  onClicked: {
    addListener: (heard: Heard) => void listeners.add(heard),
  },
  getTargetElement: (_target: number): Element | null => null,
  /** The items there are. */
  items,
  /** Tell the listeners that an item was chosen. */
  choose(info: Partial<Clicked>, tab?: Parameters<Heard>[1]) {
    for (const heard of listeners)
      heard({ menuItemId: "", editable: false, pageUrl: "", ...info }, tab);
  },
} satisfies FirefoxMenus & PageMenus & Record<string, unknown>;

/** A fresh one, before every test. */
export function resetMenus() {
  items.clear();
  listeners.clear();
  Object.assign(fakeBrowser, { menus: fakeMenus });
}
