import { beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { quiet } from "../../test/clock";
import { fakeShoko } from "../../test/fake-shoko";
import { CAT, CAT_2, SNOW } from "../../test/shoko";
import { fakeToolbar } from "../../test/toolbar";
import { ANSWERS } from "./answers";
import { ASKED, keepShoko, LIBRARY } from "./library";
import { askLibrary } from "./look";
import { type How, listen, type Shown } from "./messages";
import { MOST_LETTERS, MOST_TITLES } from "./pages";
import { type Page, SAYS_NOTHING } from "./sites";

const HOME = "http://shoko.example:8111";
const KEY = "a made up key";

const pageAt = (url: string, says: Partial<Page> = {}): Page => ({
  ...SAYS_NOTHING,
  ...says,
  url,
});

/** An episode's page on hstream.moe, as its part says it. */
const hstream = (series: string, n: number, heading: string) =>
  pageAt(`https://hstream.moe/hentai/${series}-${n}`, {
    heading: `${heading} - ${n}`,
    headingLink: `https://hstream.moe/hentai/${series}`,
  });

const CAT_1 = hstream("neko-to-denchi", 1, "Neko to Denchi");
/** One whose subtitle the site leaves out, so that the owner is asked. */
const SNOW_1 = hstream("yukidaruma-koujou", 1, "Yukidaruma Koujou");
const SNOW_2 = hstream("yukidaruma-koujou", 2, "Yukidaruma Koujou");

const OWN = {
  id: fakeBrowser.runtime.id,
  url: browser.runtime.getURL("/popup.html"),
};

/** What the listener answers `message` from `sender`, or undefined where it does not. */
async function asked(message: unknown, sender: object): Promise<unknown> {
  const [answer] = await fakeBrowser.runtime.onMessage.trigger(
    message,
    sender,
    () => undefined,
  );
  return (await answer) as unknown;
}

let toolbar: ReturnType<typeof fakeToolbar>;

beforeEach(async () => {
  toolbar = fakeToolbar();
  vi.spyOn(promised.permissions, "contains").mockResolvedValue(true);
  vi.spyOn(fakeBrowser.runtime, "getManifest").mockReturnValue({
    manifest_version: 3,
    name: "Nicentra's Toolkit",
    version: "1.2.3",
  });
  // What each tab's page says, where the background script asks it.
  vi.spyOn(promised.tabs, "sendMessage").mockImplementation(async (id: number) => {
    const page = pages.get(id);
    if (!page) throw new Error("Could not establish connection.");
    return page;
  });
  await keepShoko({ url: HOME, apiKey: KEY });
  listen();
});

const pages = new Map<number, Page>();

/** A tab that shows `page`, whose part has said nothing yet. */
async function tabOf(page: Page, isPrivate = false) {
  const { id = 0 } = await browser.tabs.create({ url: page.url });
  await fakeBrowser.tabs.update(id, { incognito: isPrivate } as object);
  pages.set(id, page);
  return id;
}

const fromTab = async (id: number, more: object = {}) => {
  const tab = await browser.tabs.get(id);
  return { id: fakeBrowser.runtime.id, url: tab.url, frameId: 0, tab, ...more };
};

/** The page of the tab says what it is, and all that follows from that is through. */
async function say(id: number, page: Page): Promise<unknown> {
  const answer = await asked(
    { tool: "shoko-nhanced", ask: "page", page },
    await fromTab(id),
  );
  await quiet();
  return answer;
}

/** A tab opened at `page`, as Firefox opens it. */
async function open(page: Page, isPrivate = false): Promise<number> {
  const id = await tabOf(page, isPrivate);
  await say(id, page);
  return id;
}

/** The tab goes to another page, with or without a load. */
async function go(id: number, page: Page): Promise<void> {
  await browser.tabs.update(id, { url: page.url });
  pages.set(id, page);
}

const own = (ask: string, args: object = {}) =>
  asked({ tool: "shoko-nhanced", ask, ...args }, OWN);
const shown = async (tab: number, how: How = "due") =>
  (await own("tab", { tab, how })) as Shown | null;

const text = (id: number) => toolbar.of(id)?.text;

describe("the toolbar's icon", () => {
  it("says of a tab what is known of its page, in its own words and colours", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    const there = await open(pageAt("https://myanimelist.net/anime/80002"));
    const some = await open(pageAt("https://anidb.net/a90001"));
    const maybe = await open(SNOW_1);
    const not = await open(pageAt("https://anidb.net/a1"));

    expect(toolbar.of(there)).toEqual({
      text: "✓",
      title: "In your Shoko",
      ground: "#15803d",
      words: "#ffffff",
    });
    expect(toolbar.of(some)).toMatchObject({
      text: "2/3",
      title: "In your Shoko: 2 of 3 episodes",
      ground: "#fbbf24",
    });
    expect(toolbar.of(maybe)).toMatchObject({
      text: "?",
      title: "Maybe in your Shoko",
    });
    expect(toolbar.of(not)).toEqual({ text: "", title: "Nicentra's Toolkit" });
  });

  it("goes by what is kept at once, and follows the new answer in every tab", async () => {
    const shoko = fakeShoko(HOME, { apiKey: KEY });
    const first = await open(pageAt("https://anidb.net/a90001"));
    const all = CAT.episodes.map((episode) => ({ ...episode, files: 1 }));
    shoko.series = [{ ...CAT, episodes: all }];
    const library = await LIBRARY.get();
    if (library) await LIBRARY.set({ ...library, at: 1 });

    const second = await tabOf(pageAt("https://myanimelist.net/anime/80001"));
    const before = toolbar.set;
    await say(second, pageAt("https://myanimelist.net/anime/80001"));

    expect(toolbar.set).toBeGreaterThan(before + 1);
    expect([text(first), text(second)]).toEqual(["✓", "✓"]);
  });

  it("follows a page that goes on without a load, and says nothing once it is about none", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    const id = await open(CAT_1);
    expect(text(id)).toBe("✓");

    const third = hstream("neko-to-denchi", 3, "Neko to Denchi");
    await go(id, third);
    await say(id, third);
    expect(text(id)).toBe("2/3");

    const none = pageAt("https://hstream.moe/search");
    await go(id, none);
    await say(id, none);
    expect(text(id)).toBe("");
  });

  it("does not say of a page what is known of the one before it", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    await askLibrary();
    const id = await tabOf(CAT_1);
    await go(id, pageAt("https://hstream.moe/search"));
    await asked(
      { tool: "shoko-nhanced", ask: "page", page: CAT_1 },
      { ...(await fromTab(id)), url: CAT_1.url },
    );
    await quiet();
    expect(toolbar.of(id)).toBeUndefined();
  });

  it("is said anew where what it goes by was changed on the options page", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    const id = await open(CAT_1);
    await keepShoko({ url: "" });
    expect(text(id)).toBe("✓");
    await own("remark");
    expect(text(id)).toBe("");
  });

  it("says of a page that was open before Shoko was known whether its episode is there", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    await keepShoko({ url: "" });
    const first = await open(CAT_1);
    const listed = await open(pageAt("https://anilist.co/anime/700001"));
    expect([text(first), text(listed)]).toEqual(["", ""]);

    await keepShoko({ url: HOME, apiKey: KEY });
    await own("askLibrary");
    await vi.waitFor(() => expect([text(first), text(listed)]).toEqual(["✓", "2/3"]));
  });

  it("goes by what is known alone in a private window, for which nothing is asked or kept", async () => {
    const { requests } = fakeShoko(HOME, { apiKey: KEY });
    const anilist = pageAt("https://anilist.co/anime/700001");
    const unknown = await open(anilist, true);
    expect(text(unknown)).toBe("");
    await shown(unknown, "now");
    expect(requests).toEqual([]);
    expect(await ASKED.get()).toBeNull();

    await askLibrary();
    const maybe = await open(SNOW_1, true);
    expect(text(maybe)).toBe("?");
    await own("answer", { tab: maybe, is: SNOW.anidb });
    expect(await ANSWERS.get()).toEqual({});
    expect(requests).toHaveLength(1);
  });
});

describe("the popup", () => {
  it("hears which episodes are there, and where the series is in Shoko", async () => {
    const shoko = fakeShoko(HOME, { apiKey: KEY });
    const id = await open(pageAt("https://anidb.net/a90001"));
    const at = { site: "AniDB", needs: null, failed: null, isPrivate: false };

    const kept = await shown(id, "kept");
    expect(kept).toMatchObject({
      ...at,
      told: { is: "there", count: { numbers: null } },
    });
    expect(shoko.arrived).toHaveLength(1);

    expect(await shown(id)).toMatchObject({
      ...at,
      told: {
        is: "there",
        name: "猫と電池",
        address: `${HOME}/webui/collection/series/11`,
        count: { here: 2, out: 3, numbers: [1, 2], episode: null },
        said: false,
      },
    });
  });

  it("has Shoko asked for everything by 'Look again'", async () => {
    const shoko = fakeShoko(HOME, { apiKey: KEY, series: [] });
    const id = await open(CAT_1);
    expect(await shown(id)).toMatchObject({ told: { is: "not" } });
    shoko.series = [CAT];
    expect(await shown(id)).toMatchObject({ told: { is: "not" } });
    expect(await shown(id, "now")).toMatchObject({
      told: { is: "there", count: { episode: { number: 1, here: true } } },
    });
    expect(text(id)).toBe("✓");
  });

  it("is told what stands in the way, with what was known before", async () => {
    const shoko = fakeShoko(HOME, { apiKey: KEY });
    const id = await open(CAT_1);
    shoko.broken = 500;
    expect(await shown(id, "now")).toMatchObject({
      failed: "Shoko responded with HTTP 500.",
      told: { is: "there", name: "猫と電池" },
    });

    vi.spyOn(promised.permissions, "contains").mockResolvedValue(false);
    expect(await shown(id, "kept")).toMatchObject({ needs: "leave" });
    await keepShoko({ url: "" });
    expect(await shown(id)).toMatchObject({ needs: "address", told: { is: "not" } });
  });

  it("has nothing of a tab that is about no series, or is gone", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    for (const url of ["https://example.org/", "https://hstream.moe/", "about:blank"])
      expect(await shown(await tabOf(pageAt(url)))).toBeNull();
    expect(await shown(99)).toBeNull();
  });

  it("goes by the address alone where the page's part does not answer", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    const { id = 0 } = await browser.tabs.create({
      url: "https://hstream.moe/hentai/neko-to-denchi-1",
    });
    expect(await shown(id)).toMatchObject({ told: { is: "there", name: CAT.name } });
  });

  it("takes an answer, which the next episode knows, and takes it back", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    const first = await open(SNOW_1);
    const second = await open(SNOW_2);
    expect(await shown(first)).toMatchObject({
      told: {
        is: "maybe",
        candidates: [{ anidb: SNOW.anidb, name: SNOW.name, year: 2021, episodes: 2 }],
      },
    });

    expect(await own("answer", { tab: first, is: SNOW.anidb })).toMatchObject({
      told: { is: "there", name: SNOW.name, said: true },
    });
    expect(await ANSWERS.get()).toEqual({
      "hstream/yukidaruma-koujou": { is: SNOW.anidb },
    });
    await vi.waitFor(() => expect([text(first), text(second)]).toEqual(["✓", "1/2"]));
    // Its second episode is not there.
    expect(await shown(second)).toMatchObject({
      told: { count: { episode: { number: 2, here: false } } },
    });

    expect(await own("takeBack", { tab: second })).toMatchObject({
      told: { is: "maybe" },
    });
    expect(await ANSWERS.get()).toEqual({});
    expect([text(first), text(second)]).toEqual(["?", "?"]);
  });

  it("takes 'None of these' of every candidate", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    const third = await open(pageAt("https://hstream.moe/hentai/neko-to-denchi-s3-1"));
    expect(text(third)).toBe("?");

    expect(await own("answer", { tab: third, is: null })).toMatchObject({
      told: { is: "not", said: true },
    });
    const { "hstream/neko-to-denchi-s3": none } = await ANSWERS.get();
    expect(none).toEqual({
      not: expect.arrayContaining([CAT.anidb, CAT_2.anidb]) as number[],
    });
    expect(text(third)).toBe("");
  });

  it("does not keep an answer that was not asked for", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    const id = await open(SNOW_1);
    await own("answer", { tab: id, is: CAT.anidb });
    const there = await open(CAT_1);
    await own("answer", { tab: there, is: null });
    expect(await ANSWERS.get()).toEqual({});
  });
});

describe("what the page hears", () => {
  it("is nothing: no answer, no address and no key", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    const sent = vi.spyOn(promised.tabs, "sendMessage");
    const id = await tabOf(CAT_1);

    expect(await say(id, CAT_1)).toBeNull();
    await shown(id);

    expect(sent.mock.calls.length).toBeGreaterThan(0);
    for (const [, message] of sent.mock.calls)
      expect(message).toEqual({ tool: "shoko-nhanced", ask: "say" });
  });
});

describe("the background's listener", () => {
  const SAYS = { tool: "shoko-nhanced", ask: "page", page: CAT_1 };
  const TAB = { tool: "shoko-nhanced", ask: "tab", tab: 1, how: "kept" };
  const FROM_SITE = {
    id: fakeBrowser.runtime.id,
    url: CAT_1.url,
    frameId: 0,
    tab: { id: 1, incognito: false },
  };

  it.each([
    ["another tool's message", { ...SAYS, tool: "eh-nhanced" }],
    ["a kind it does not know", { ...SAYS, ask: "settings" }],
    ["a kind of the object's own", { tool: "shoko-nhanced", ask: "constructor" }],
    ["a field it does not know", { ...SAYS, url: CAT_1.url }],
    ["a message without its field", { tool: "shoko-nhanced", ask: "page" }],
    ["a page with a field too many", { ...SAYS, page: { ...CAT_1, key: "x" } }],
    ["a page with a field too few", { ...SAYS, page: { url: CAT_1.url } }],
    ["a heading that is no text", { ...SAYS, page: { ...CAT_1, heading: 1 } }],
    [
      "a heading that is too long",
      { ...SAYS, page: { ...CAT_1, heading: "x".repeat(MOST_LETTERS + 1) } },
    ],
    [
      "too many titles",
      { ...SAYS, page: { ...CAT_1, titles: Array(MOST_TITLES + 1).fill("x") } },
    ],
    ["another site's page", { ...SAYS, page: pageAt("https://anidb.net/a1") }],
    ["a page of no site", { ...SAYS, page: pageAt("https://example.org/") }],
    ["a kind for the extension's own pages", TAB],
    ["the asking of Shoko", { tool: "shoko-nhanced", ask: "askLibrary" }],
    ["an answer", { tool: "shoko-nhanced", ask: "answer", tab: 1, is: 1 }],
    ["no object", "page"],
    ["a list", [SAYS]],
  ])("leaves %s from a site's page alone", async (_what, message) => {
    const { requests } = fakeShoko(HOME);
    expect(await asked(message, FROM_SITE)).toBeUndefined();
    await quiet();
    expect(requests).toEqual([]);
  });

  it.each([
    ["another extension", { ...FROM_SITE, id: "another@example.org" }],
    ["another site", { ...FROM_SITE, url: "https://example.org/hentai/x-1" }],
    ["a look-alike host", { ...FROM_SITE, url: "https://hstream.moe.example.org/" }],
    ["http://", { ...FROM_SITE, url: "http://hstream.moe/hentai/neko-to-denchi-1" }],
    ["a frame in the page", { ...FROM_SITE, frameId: 3 }],
    ["no tab", { ...FROM_SITE, tab: undefined }],
    ["an extension's page", OWN],
    ["nobody", {}],
  ])("does not take a page from %s", async (_who, sender) => {
    const { requests } = fakeShoko(HOME);
    expect(await asked(SAYS, sender)).toBeUndefined();
    await quiet();
    expect(requests).toEqual([]);
  });

  it.each([
    ["how it does not know", { ...TAB, how: "always" }],
    ["a tab that is no number", { ...TAB, tab: "1" }],
    ["a field too many", { ...TAB, url: CAT_1.url }],
    [
      "an answer that is no number",
      { tool: "shoko-nhanced", ask: "answer", tab: 1, is: "1" },
    ],
    ["a page's kind", SAYS],
  ])("leaves %s from the extension's own page alone", async (_what, message) => {
    expect(await asked(message, OWN)).toBeUndefined();
  });

  it("does not take the popup's kind from another extension's page", async () => {
    for (const sender of [
      { ...OWN, id: "another@example.org" },
      { ...OWN, url: "moz-extension://another/popup.html" },
    ])
      expect(await asked(TAB, sender)).toBeUndefined();
  });
});
