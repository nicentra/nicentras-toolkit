import { describe, expect, it } from "vitest";
import { browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import contentScript from "../../entrypoints/danbooru-nhanced.content";
import { listen } from "./messages";
import { SITE } from "./site";

const OPEN = { tool: "danbooru-nhanced", ask: "openOptions" };
const FROM_DANBOORU = {
  id: fakeBrowser.runtime.id,
  url: "https://danbooru.donmai.us/posts?tags=red_scarf",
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

describe("the background's answer to Danbooru's page", () => {
  it("shows the tool's section of the options page in a new tab", async () => {
    const tabs = await asked(OPEN, FROM_DANBOORU);

    expect(tabs).toEqual([
      expect.objectContaining({ url: `${OPTIONS}#danbooru-nhanced`, active: true }),
    ]);
  });

  it("shows the options page where it is open already, with no second tab", async () => {
    const open = await browser.tabs.create({ url: OPTIONS, active: false });

    const tabs = await asked(OPEN, FROM_DANBOORU);

    expect(tabs).toEqual([
      expect.objectContaining({
        id: open.id,
        url: `${OPTIONS}#danbooru-nhanced`,
        active: true,
      }),
    ]);
  });

  it.each([
    ["another tool's message", { tool: "media-toolkit", ask: "openOptions" }],
    ["a kind it does not know", { tool: "danbooru-nhanced", ask: "send" }],
    ["a field it does not know", { ...OPEN, url: "about:config" }],
    ["no object", "openOptions"],
    ["nothing", null],
  ])("refuses %s", async (_, message) => {
    const tabs = await asked(message, FROM_DANBOORU);

    expect(tabs).toEqual([]);
  });

  it.each([
    ["another extension", { ...FROM_DANBOORU, id: "someone-else@example.org" }],
    ["a page of another site", { ...FROM_DANBOORU, url: "https://example.org/posts" }],
    [
      "a site that only begins like Danbooru",
      { ...FROM_DANBOORU, url: "https://danbooru.donmai.us.example.org/" },
    ],
    ["a page of plain http", { ...FROM_DANBOORU, url: "http://danbooru.donmai.us/" }],
    ["a sender with no page", { id: FROM_DANBOORU.id }],
  ])("refuses a message from %s", async (_, sender) => {
    const tabs = await asked(OPEN, sender);

    expect(tabs).toEqual([]);
  });

  it("answers every page the content script runs on", () => {
    const { matches } = contentScript;
    const pages = Array.isArray(matches) ? matches : [];

    expect(pages).not.toEqual([]);
    for (const match of pages)
      expect(new URL(match.replaceAll("*", "x")).origin).toBe(SITE);
  });
});
