// What a tool's background part does when its part in a site's page asks for
// the tool's settings (a gear, "Manage…"): show the tool's page of the
// options page, which a content script cannot open itself.
import { browser } from "wxt/browser";

/**
 * Show `at` on the options page (`options.html#<at>`), a tool's page by its
 * id or a group of it (`<tool>/<group>`): in the tab where the page is open
 * already, which is brought to the front and follows its address there
 * without being loaded again, or else in a new tab.
 */
export async function showSection(at: string): Promise<void> {
  const page = browser.runtime.getURL("/options.html");
  const address = `${page}#${at}`;
  // The extension sees the addresses of its own pages without a permission.
  const open = (await browser.tabs.query({})).find(
    (tab) => tab.url?.split("#")[0] === page,
  );
  if (open?.id === undefined) {
    await browser.tabs.create({ url: address, active: true });
    return;
  }
  await browser.tabs.update(open.id, { url: address, active: true });
  await browser.windows.update(open.windowId, { focused: true });
}
