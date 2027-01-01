// "Search on Danbooru" in Firefox's own right-click menu on Twitter (#100):
// on a post's picture or video, and on a link to a post, it opens Danbooru's
// search for the posts whose source is that post, in a tab beside. Nothing of
// Danbooru is asked beforehand: its own page says where there is none.
//
// Which post it is, a link the menu was opened on says by itself, as on a
// picture in the timeline. Else the page is asked (`page/post-at.ts`), as only
// it knows whether the picture is the picture view's, whose post the address
// names, or a reply's or a quoted post's beside it. Where the page cannot
// tell, it says so, and nothing is opened.
import { browser, type Browser } from "wxt/browser";
import { searchOfXPost } from "../danbooru-nhanced/source";
import { isStatusId, postIdOf } from "./link";
import { type Clicked, menus } from "./menus";
import { postAsk } from "./messages";
import { SITE } from "./site";

const TITLE = "Search on Danbooru";

/**
 * The item, as two, of which Firefox shows the one that fits. Two that fit
 * would be put into a submenu.
 * - On a picture or a link, by its address: a post's pictures and the stills
 *   of its videos, and the addresses of posts. An avatar, a banner and an
 *   emoji have others.
 * - On a video, by the page alone: Twitter streams most, and Firefox then
 *   gives the video no address. An item that goes by addresses throws inside
 *   Firefox there, and takes every extension's items out of that menu
 *   (`enabledForContext`, Firefox 162).
 */
const ITEMS = [
  {
    id: "twitter-nhanced.search",
    title: TITLE,
    contexts: ["image", "link"],
    documentUrlPatterns: [`${SITE}/*`],
    targetUrlPatterns: [
      ...[
        "media",
        "ext_tw_video_thumb",
        "amplify_video_thumb",
        "tweet_video_thumb",
      ].map((kind) => `https://pbs.twimg.com/${kind}/*`),
      `${SITE}/*/status/*`,
    ],
  },
  {
    id: "twitter-nhanced.search-video",
    title: TITLE,
    contexts: ["video"],
    documentUrlPatterns: [`${SITE}/*`],
  },
] satisfies Browser.contextMenus.CreateProperties[];

/** Firefox's tab, and its properties of a new one, which the types (Chrome's) lack: the cookie store. */
type FirefoxTab = Browser.tabs.Tab & { cookieStoreId?: string };
type FirefoxCreateProperties = Browser.tabs.CreateProperties & {
  cookieStoreId?: string;
};

/**
 * Put the item into the menu, and hear it chosen.
 *
 * Firefox keeps an event page's items while the script is stopped, and on
 * disk from one start of Firefox to the next, but drops them at an update of
 * the extension. So they are made each time the script begins: one that is
 * there already is an error that changes nothing, and is passed over.
 */
export function listen(): void {
  menus().onClicked.addListener((info, tab) => {
    if (tab && ITEMS.some(({ id }) => id === info.menuItemId)) void search(info, tab);
  });
  for (const item of ITEMS) {
    menus().create(item, () => {
      const why = browser.runtime.lastError?.message;
      if (why && !why.includes("already exists"))
        console.error(`"${TITLE}" is not in the menu: ${why}`);
    });
  }
}

/** Open Danbooru's search for the post the menu was opened on, beside its tab. */
async function search(info: Clicked, tab: FirefoxTab): Promise<void> {
  const id = (info.linkUrl && postIdOf(info.linkUrl)) || (await askPage(info, tab));
  if (!id) return;
  await browser.tabs.create({
    url: searchOfXPost(id),
    active: true,
    windowId: tab.windowId,
    openerTabId: tab.id,
    index: tab.index + 1,
    cookieStoreId: tab.cookieStoreId,
  } as FirefoxCreateProperties);
}

/** The id the page gives for the element the menu was opened on, or null where it cannot tell, which it says itself. */
async function askPage(info: Clicked, tab: FirefoxTab): Promise<string | null> {
  if (tab.id === undefined || info.targetElementId === undefined) return null;
  const answer: unknown = await browser.tabs
    .sendMessage(tab.id, postAsk(info.targetElementId))
    .catch(() => null);
  return isStatusId(answer) ? answer : null;
}
