// Firefox's `menus`, which the types (Chrome's) know as `contextMenus` only,
// without what Firefox alone has: the element a menu was opened on.
import { type Browser, browser } from "wxt/browser";

/** What was clicked: Chrome's, with the number Firefox gives the element the menu was opened on. */
export interface Clicked extends Browser.contextMenus.OnClickData {
  targetElementId?: number;
}

export interface FirefoxMenus {
  create(
    item: Browser.contextMenus.CreateProperties,
    made: () => void,
  ): number | string;
  onClicked: {
    addListener(heard: (info: Clicked, tab?: Browser.tabs.Tab) => void): void;
  };
}

/** What a content script has of it: the element of a number, or null where it is gone or another menu was opened since. */
export interface PageMenus {
  getTargetElement(targetElementId: number): Element | null;
}

/** The background script's menus. */
export const menus = () => (browser as typeof browser & { menus: FirefoxMenus }).menus;

/** A content script's. */
export const pageMenus = () => (browser as typeof browser & { menus: PageMenus }).menus;
