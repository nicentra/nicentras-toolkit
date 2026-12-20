import { beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import contentScript from "../../entrypoints/eh-nhanced.content";
import { artistsIn, listen, MOST_TYPED } from "./messages";
import { SITES } from "./site";

const OPEN = { tool: "eh-nhanced", ask: "openOptions" };
const SUGGEST = { tool: "eh-nhanced", ask: "suggest", text: "tes" };
const FROM_SITE = {
  id: fakeBrowser.runtime.id,
  url: "https://e-hentai.org/?f_search=a%3Atest",
};
const OPTIONS = browser.runtime.getURL("/options.html");

/**
 * The API's answer to `a:tes`, as the real API gave it on 2026-12-20: the
 * keys are the tags' ids, and their order is the ranking, which is not the
 * order of their numbers.
 */
const TAGSUGGEST = String.raw`{"tags":{"2407":{"ns":"artist","tn":"azuma tesshin"},"108626":{"ns":"artist","tn":"testa"},"415161":{"ns":"artist","tn":"tes \"the\" mel"},"259861":{"ns":"artist","tn":"tes"}}}`;

/** What the listener answers `message` from `sender`, or undefined where it does not. */
async function asked(message: unknown, sender: object) {
  listen();
  const [answer] = await fakeBrowser.runtime.onMessage.trigger(
    message,
    sender,
    () => undefined,
  );
  return (await answer) as unknown;
}

let api: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  api = vi.fn<typeof fetch>(async () => new Response(TAGSUGGEST, { status: 200 }));
  vi.stubGlobal("fetch", api);
});

describe("the background's answer to the sites' pages", () => {
  it("gives the artists the API suggests, in the API's order", async () => {
    expect(await asked(SUGGEST, FROM_SITE)).toEqual([
      "azuma tesshin",
      "testa",
      'tes "the" mel',
      "tes",
    ]);
  });

  it("asks the API as the user script does, without the browser's cookies", async () => {
    await asked(SUGGEST, { ...FROM_SITE, url: "https://exhentai.org/" });

    expect(api).toHaveBeenCalledOnce();
    const [address, request] = api.mock.calls[0] ?? [];
    expect(address).toBe("https://api.e-hentai.org/api.php");
    expect(request).toMatchObject({ method: "POST", credentials: "omit" });
    expect(JSON.parse(request?.body as string)).toEqual({
      method: "tagsuggest",
      text: "a:tes",
    });
  });

  it("fails where the API fails, so that the page offers the list alone", async () => {
    api.mockResolvedValue(new Response("", { status: 503 }));

    await expect(asked(SUGGEST, FROM_SITE)).rejects.toThrow("503");
  });

  it("shows the tool's section of the options page", async () => {
    await asked(OPEN, FROM_SITE);

    const tabs = await browser.tabs.query({});
    expect(tabs.filter((tab) => tab.url?.startsWith(OPTIONS))).toEqual([
      expect.objectContaining({ url: `${OPTIONS}#eh-nhanced`, active: true }),
    ]);
  });

  it.each([
    ["another tool's message", { ...SUGGEST, tool: "danbooru-nhanced" }],
    ["a kind it does not know", { tool: "eh-nhanced", ask: "sendTorrent", text: "x" }],
    ["a field it does not know", { ...SUGGEST, url: "https://example.org/" }],
    ["a field the kind does not take", { ...OPEN, text: "tes" }],
    ["a message without its field", { tool: "eh-nhanced", ask: "suggest" }],
    ["text that is no text", { ...SUGGEST, text: ["tes"] }],
    ["text longer than a search", { ...SUGGEST, text: "t".repeat(MOST_TYPED + 1) }],
    ["a kind of the object's own", { tool: "eh-nhanced", ask: "constructor" }],
    ["no object", "suggest"],
    ["a list", [SUGGEST]],
    ["nothing", null],
  ])("refuses %s", async (_, message) => {
    expect(await asked(message, FROM_SITE)).toBeUndefined();
    expect(api).not.toHaveBeenCalled();
  });

  it("takes text as long as a search", async () => {
    await asked({ ...SUGGEST, text: "t".repeat(MOST_TYPED) }, FROM_SITE);

    expect(api).toHaveBeenCalledOnce();
  });

  it.each([
    ["another extension", { ...FROM_SITE, id: "someone-else@example.org" }],
    ["a page of another site", { ...FROM_SITE, url: "https://example.org/" }],
    ["the forums of the site", { ...FROM_SITE, url: "https://forums.e-hentai.org/" }],
    [
      "a site that only begins like the site",
      { ...FROM_SITE, url: "https://e-hentai.org.example.org/" },
    ],
    ["a page of plain http", { ...FROM_SITE, url: "http://e-hentai.org/" }],
    ["a sender with no page", { id: FROM_SITE.id }],
  ])("refuses a message from %s", async (_, sender) => {
    expect(await asked(SUGGEST, sender)).toBeUndefined();
    expect(api).not.toHaveBeenCalled();
  });

  it("answers every page the content script runs on", () => {
    const { matches } = contentScript;
    const pages = Array.isArray(matches) ? matches : [];

    expect(pages).not.toEqual([]);
    for (const match of pages)
      expect(SITES).toContain(new URL(match.replaceAll("*", "x")).origin);
  });
});

describe("the artists in the API's answer", () => {
  it("are only the artists, in the order they are written", () => {
    expect(
      artistsIn(
        '{"tags":{"9":{"ns":"female","tn":"stockings"},"3":{"ns":"artist","tn":"b"},"1":{"ns":"artist", "tn" : "a"}}}',
      ),
    ).toEqual(["b", "a"]);
  });

  it("are none in an answer that has none", () => {
    expect(artistsIn('{"tags":[]}')).toEqual([]);
    expect(artistsIn("<html>")).toEqual([]);
  });
});
