// What a tool's background part does when its part in a site's page asks for
// the tool's settings (a gear, "Manage…"): show the tool's section of the
// options page, which a content script cannot open itself.
import { browser } from "wxt/browser";

/**
 * Show the section of the options page whose heading is `id`
 * (`options.html#<id>`, which `ToolSection` goes to): in the tab where the
 * page is open already, which is brought to the front and goes to the
 * section, or else in a new tab.
 */
export async function showSection(id: string): Promise<void> {
  const page = browser.runtime.getURL("/options.html");
  const address = `${page}#${id}`;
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
