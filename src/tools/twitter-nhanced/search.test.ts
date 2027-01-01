import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { fakeMenus } from "../../test/menus";
import type { Clicked } from "./menus";
import { listen } from "./search";

/** The tab the menu was opened in: the third of its window, in a container. */
const TAB = {
  id: 7,
  index: 2,
  windowId: 3,
  cookieStoreId: "firefox-container-1",
} as unknown as Parameters<typeof fakeMenus.choose>[1];
const ITEM = "twitter-nhanced.search.danbooru";

beforeEach(() => listen());

/** Choose the item, the page answering `answer` where it is asked: what it was asked, and the tabs opened. */
async function chosen(info: Partial<Clicked>, answer: unknown = null, tab = TAB) {
  const ask = vi.spyOn(promised.tabs, "sendMessage").mockResolvedValue(answer);
  const open = vi
    .spyOn(promised.tabs, "create")
    .mockResolvedValue({} as Awaited<ReturnType<typeof promised.tabs.create>>);
  fakeMenus.choose({ menuItemId: ITEM, targetElementId: 41, ...info }, tab);
  await new Promise((resolve) => setTimeout(resolve));
  return { asked: ask.mock.calls, opened: open.mock.calls.map(([tab]) => tab) };
}

const searchOf = (id: string) =>
  `https://danbooru.donmai.us/posts?tags=source%3A*%2Fstatus%2F${id}*`;

describe("the item chosen", () => {
  it("opens the search for the post a picture's link names, without asking the page", async () => {
    const { asked, opened } = await chosen({
      linkUrl: "https://x.com/made_up_artist/status/7/photo/1",
      srcUrl: "https://pbs.twimg.com/media/made-up?format=jpg",
    });

    expect(asked).toEqual([]);
    expect(opened).toEqual([
      {
        url: searchOf("7"),
        active: true,
        windowId: 3,
        openerTabId: 7,
        index: 3,
        cookieStoreId: "firefox-container-1",
      },
    ]);
  });

  it("opens the search for the post the page names, where no link does", async () => {
    const { asked, opened } = await chosen({}, "8");

    expect(asked).toEqual([
      [7, { tool: "twitter-nhanced", ask: "postAt", target: 41 }],
    ]);
    expect(opened).toEqual([expect.objectContaining({ url: searchOf("8") })]);
  });

  it("asks the page where the link leads to no post", async () => {
    const { opened } = await chosen({ linkUrl: "https://x.com/made_up_artist" }, "8");
    expect(opened).toEqual([expect.objectContaining({ url: searchOf("8") })]);
  });

  it("does the same on a video", async () => {
    const { opened } = await chosen(
      { menuItemId: "twitter-nhanced.search-video.danbooru" },
      "8",
    );
    expect(opened).toHaveLength(1);
  });

  it.each([
    ["cannot tell", null],
    ["answers what is no post's number", "8 rating:e"],
    ["answers something else", { id: "8" }],
  ])("opens nothing where the page %s", async (_, answer) => {
    expect((await chosen({}, answer)).opened).toEqual([]);
  });

  it("opens nothing where the page is not there to answer", async () => {
    const open = vi.spyOn(promised.tabs, "create");
    vi.spyOn(promised.tabs, "sendMessage").mockRejectedValue(new Error("No page."));
    fakeMenus.choose({ menuItemId: ITEM, targetElementId: 41 }, TAB);
    await new Promise((resolve) => setTimeout(resolve));
    expect(open).not.toHaveBeenCalled();
  });

  it("leaves another tool's item alone", async () => {
    const { asked, opened } = await chosen({
      menuItemId: "another",
      linkUrl: "https://x.com/made_up_artist/status/7",
    });
    expect([asked, opened]).toEqual([[], []]);
  });
});

it("makes the items anew each time the script begins, and passes over those there are", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  // A submenu's item after the one it is in, which Firefox has to know by then.
  expect(
    [...fakeMenus.items.values()].map(({ id, parentId }) => [id, parentId]),
  ).toEqual([
    ["twitter-nhanced.search", undefined],
    [ITEM, "twitter-nhanced.search"],
    ["twitter-nhanced.search-video", undefined],
    ["twitter-nhanced.search-video.danbooru", "twitter-nhanced.search-video"],
  ]);

  listen();

  expect(fakeMenus.items.size).toBe(4);
  expect(error).not.toHaveBeenCalled();
});

it("says in the console why an item could not be made", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(fakeBrowser.runtime, "lastError", "get").mockReturnValue({
    message: "Something else.",
  });
  fakeMenus.items.clear();

  listen();

  expect(error).toHaveBeenCalledWith(expect.stringContaining("Something else."));
});
