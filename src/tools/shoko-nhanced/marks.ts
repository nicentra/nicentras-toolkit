// What the toolbar's icon says of each tab (#129), set by the background
// script, which Firefox keeps while the script is stopped. It is the tab's
// own (`tabId`): Firefox takes it away as the tab goes to another page, and
// leaves it where a page goes on by itself without a load, so each page's
// part says what the page is about by then, also where that is nothing any
// more.
import { browser } from "wxt/browser";
import { look } from "./look";
import { pageOf } from "./pages";
import type { Page } from "./sites";
import { badgeOf, type Badge } from "./words";

/** The app's status colours, each with words that are readable on it: 4.5:1 at least. */
const COLOURS: Record<Badge["tone"], { ground: string; words: string }> = {
  ok: { ground: "#15803d", words: "#ffffff" },
  warn: { ground: "#fbbf24", words: "#000000" },
};

/** The marks, one after the other, so that the last one asked for is the last one set. */
let marking: Promise<void> = Promise.resolve();

/** Say on the icon what is known of `page`, which the tab `tabId` shows. */
export function mark(tabId: number, page: Page): Promise<void> {
  marking = marking.catch(() => undefined).then(() => markNow(tabId, page));
  return marking;
}

async function markNow(tabId: number, page: Page): Promise<void> {
  const badge = badgeOf(await look(page));
  // The tab went on meanwhile, and its new page says itself what it is about,
  // or the tab is gone.
  const tab = await browser.tabs.get(tabId).catch(() => null);
  if (tab?.url !== page.url) return;
  if (badge) {
    const { ground, words } = COLOURS[badge.tone];
    await browser.action.setBadgeBackgroundColor({ tabId, color: ground });
    await browser.action.setBadgeTextColor({ tabId, color: words });
  }
  await browser.action.setBadgeText({ tabId, text: badge?.text ?? "" });
  await browser.action.setTitle({
    tabId,
    title: badge?.tip ?? browser.runtime.getManifest().name,
  });
}

/** The pages of the sites that are open, each with its tab. */
export async function openPages(): Promise<
  { id: number; page: Page; isPrivate: boolean }[]
> {
  const tabs = await browser.tabs.query({});
  const open = await Promise.all(
    tabs.map(async (tab) => {
      const page = await pageOf(tab);
      return page && tab.id !== undefined
        ? [{ id: tab.id, page, isPrivate: tab.incognito }]
        : [];
    }),
  );
  return open.flat();
}

/** Say anew on the icon of each tab of the sites what is known of its page. */
export async function markAll(): Promise<void> {
  await Promise.all((await openPages()).map(({ id, page }) => mark(id, page)));
}
