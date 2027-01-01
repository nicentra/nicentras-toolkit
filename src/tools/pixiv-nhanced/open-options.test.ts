import { expect, it } from "vitest";
import { browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { askOptions, listen } from "./open-options";

const OPEN = { tool: "pixiv-nhanced", ask: "openOptions" };
const FROM_PIXIV = {
  id: fakeBrowser.runtime.id,
  url: "https://www.pixiv.net/bookmark_new_illust.php",
};
const OPTIONS = browser.runtime.getURL("/options.html");

/** What the listener does with `message` from `sender`: the tabs of the options page after it. */
async function asked(message: unknown, sender: object) {
  listen();
  const [answer] = await fakeBrowser.runtime.onMessage.trigger(
    message,
    sender,
    () => undefined,
  );
  // What it does, or nothing where it refuses.
  await answer;
  const tabs = await browser.tabs.query({});
  return tabs.filter((tab) => tab.url?.startsWith(OPTIONS));
}

it("shows the preview's group of the options page in a new tab", async () => {
  expect(await asked(OPEN, FROM_PIXIV)).toEqual([
    expect.objectContaining({ url: `${OPTIONS}#pixiv-nhanced/preview`, active: true }),
  ]);
});

it("goes to the group where the options page is open already, with no second tab", async () => {
  const open = await browser.tabs.create({
    url: `${OPTIONS}#danbooru-nhanced`,
    active: false,
  });

  expect(await asked(OPEN, FROM_PIXIV)).toEqual([
    expect.objectContaining({
      id: open.id,
      url: `${OPTIONS}#pixiv-nhanced/preview`,
      active: true,
    }),
  ]);
});

it("is asked by the preview with a message the listener takes", async () => {
  const sent: unknown[] = [];
  fakeBrowser.runtime.onMessage.addListener((message: unknown) => {
    sent.push(message);
  });

  await askOptions();

  expect(sent).toEqual([OPEN]);
});

it.each([
  ["another tool's message", { ...OPEN, tool: "danbooru-nhanced" }],
  ["a kind it does not know", { ...OPEN, ask: "follow" }],
  ["a field too many", { ...OPEN, url: "about:config" }],
  ["a field missing", { tool: OPEN.tool }],
  ["a list", [OPEN]],
  ["no object", "openOptions"],
  ["nothing", null],
])("refuses %s", async (_, message) => {
  expect(await asked(message, FROM_PIXIV)).toEqual([]);
});

it.each([
  ["another extension", { ...FROM_PIXIV, id: "someone-else@example.org" }],
  ["a page of another site", { ...FROM_PIXIV, url: "https://example.org/" }],
  [
    "a site that only begins like pixiv",
    { ...FROM_PIXIV, url: "https://www.pixiv.net.example.org/" },
  ],
  ["another host of pixiv's", { ...FROM_PIXIV, url: "https://accounts.pixiv.net/" }],
  ["a page of plain http", { ...FROM_PIXIV, url: "http://www.pixiv.net/" }],
  ["a page of the extension's own", { ...FROM_PIXIV, url: OPTIONS }],
  ["a sender with no page", { id: FROM_PIXIV.id }],
])("refuses a message from %s", async (_, sender) => {
  expect(await asked(OPEN, sender)).toEqual([]);
});
