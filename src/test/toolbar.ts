// The extension's icon in the toolbar (`action`), whose badge and tip
// `fakeBrowser` lacks: what it says of each tab, as Firefox keeps it.
import type { Browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";

/** What the icon says of a tab. */
export type Shown = { text: string; title: string; ground?: string; words?: string };

/** Put an icon that says nothing in place for the test; what it says of a tab, and how often that was set. */
export function fakeToolbar(): { of(tabId: number): Shown | undefined; set: number } {
  const tabs = new Map<number, Shown>();
  const toolbar = { of: (tabId: number) => tabs.get(tabId), set: 0 };
  const change = (tabId: number | undefined, changes: Partial<Shown>) => {
    if (tabId === undefined) throw new Error("The icon is said for a tab alone.");
    tabs.set(tabId, { text: "", title: "", ...tabs.get(tabId), ...changes });
  };
  const action = {
    async setBadgeText({ tabId, text }: Browser.action.BadgeTextDetails) {
      toolbar.set += 1;
      change(tabId, { text: text ?? "" });
    },
    async setTitle({ tabId, title }: Browser.action.TitleDetails) {
      change(tabId, { title });
    },
    async setBadgeBackgroundColor({ tabId, color }: Browser.action.BadgeColorDetails) {
      change(tabId, { ground: String(color) });
    },
    async setBadgeTextColor({ tabId, color }: Browser.action.BadgeColorDetails) {
      change(tabId, { words: String(color) });
    },
  };
  Object.assign(fakeBrowser, { action });
  return toolbar;
}
