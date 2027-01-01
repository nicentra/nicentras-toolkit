import { describe, expect, it, vi } from "vitest";
import { type Browser, browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { AWAKE_EVERY } from "@/background/awake";
import contentScript from "../../entrypoints/danbooru-nhanced.content";
import { promised } from "../../test/browser";
import { stubDanbooru } from "../../test/danbooru-fetch";
import { fakePorts } from "../../test/ports";
import { isBookmarked, shareOnPixiv } from "../pixiv-nhanced/on-pixiv";
import { shareOnX } from "../twitter-nhanced/on-x";
import { askBookmarked, askShare, type Heard, listen } from "./messages";
import { SITE } from "./site";

vi.mock("../twitter-nhanced/on-x", () => ({ shareOnX: vi.fn() }));
vi.mock("../pixiv-nhanced/on-pixiv", () => ({
  shareOnPixiv: vi.fn(),
  isBookmarked: vi.fn(),
}));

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

const SHARE = { tool: "danbooru-nhanced", ask: "share", post: 1002, undo: false };
const FROM_PAGE = {
  ...FROM_DANBOORU,
  tab: { id: 7, cookieStoreId: "firefox-default" },
};
const SHARED_ON_X = {
  shared: {
    signedOut: false,
    like: "done",
    repost: "done",
    follow: "done",
    name: "made_up_artist",
  },
} as const;

/** Share on X as Twitter nHanced does, its turn come at once in the hidden tab. */
function sharesOnX() {
  vi.mocked(shareOnX).mockImplementation(async (_, __, turn) => {
    turn?.begins?.();
    return SHARED_ON_X;
  });
}

/**
 * Connect to the background script from `sender` and send `message` on the
 * port: what came back over it, and whether the background script closed it.
 */
async function overPort(message: unknown, sender: object = FROM_PAGE) {
  listen();
  fakePorts(sender);
  const port = browser.runtime.connect({ name: "danbooru-nhanced" });
  const heard: Heard[] = [];
  let closed = false;
  port.onMessage.addListener((said: Heard) => {
    heard.push(said);
  });
  port.onDisconnect.addListener(() => {
    closed = true;
  });
  port.postMessage(message);
  await vi.waitFor(() =>
    expect(closed || heard.some((said) => "done" in said || "failed" in said)).toBe(
      true,
    ),
  );
  return { heard, closed };
}

describe("a share over a port", () => {
  it("is shared where Danbooru says the source is, each step said, then what came of it", async () => {
    stubDanbooru();
    sharesOnX();

    const { heard } = await overPort(SHARE);

    expect(heard).toEqual([
      { step: "Asking Danbooru for the post's source…" },
      { step: "Liking and retweeting on Twitter…" },
      {
        done: "Copied the link, liked and retweeted on Twitter, and followed @made_up_artist.",
        shared: true,
        fellShort: false,
      },
    ]);
    expect(shareOnX).toHaveBeenCalledExactlyOnceWith(
      "1870000000000000001",
      false,
      expect.anything(),
    );
  });

  it("is said to the page as the steps come, and ends with what came of it", async () => {
    stubDanbooru();
    sharesOnX();
    listen();
    fakePorts(FROM_PAGE);
    const steps: string[] = [];

    const end = await askShare({ post: 1002, undo: false }, (step) => steps.push(step));

    expect(end).toEqual({
      words:
        "Copied the link, liked and retweeted on Twitter, and followed @made_up_artist.",
      shared: true,
      fellShort: false,
    });
    expect(steps).toEqual([
      "Asking Danbooru for the post's source…",
      "Liking and retweeting on Twitter…",
    ]);
  });

  it("is refused from a tab of a container, in words, and nothing is asked", async () => {
    const { asked } = stubDanbooru();

    const { heard } = await overPort(SHARE, {
      ...FROM_PAGE,
      tab: { id: 7, cookieStoreId: "firefox-container-2" },
    });

    expect(heard).toEqual([
      {
        failed:
          "Copied the link. Sharing works from tabs outside containers and private windows, so nothing else was done.",
      },
    ]);
    expect(asked).toEqual([]);
    expect(shareOnX).not.toHaveBeenCalled();
  });

  it("says nothing of an error it does not know but that something went wrong", async () => {
    stubDanbooru();
    vi.mocked(shareOnPixiv).mockRejectedValue(
      new Error("tabs.create: a secret detail"),
    );

    const { heard } = await overPort({ ...SHARE, post: 1001 });

    expect(heard.at(-1)).toEqual({ failed: "Something went wrong in the extension." });
  });

  it.each([
    ["another tool's message", { ...SHARE, tool: "twitter-nhanced" }],
    ["a kind it does not know", { ...SHARE, ask: "openOptions" }],
    ["a field too many", { ...SHARE, source: "https://x.com/someone/status/1" }],
    ["a field missing", { tool: SHARE.tool, ask: SHARE.ask, post: SHARE.post }],
    ["a post that is no number", { ...SHARE, post: "1002" }],
    ["a post that is no post's", { ...SHARE, post: 0 }],
    ["an undo that is no flag", { ...SHARE, undo: "no" }],
    ["no object", "share"],
  ])("is refused with %s, and the port closed", async (_, message) => {
    const { asked } = stubDanbooru();

    expect(await overPort(message)).toEqual({ heard: [], closed: true });
    expect(asked).toEqual([]);
  });

  it.each([
    ["another extension", { ...FROM_PAGE, id: "someone-else@example.org" }],
    ["a page of another site", { ...FROM_PAGE, url: "https://example.org/posts" }],
    [
      "a site that only begins like Danbooru",
      { ...FROM_PAGE, url: "https://danbooru.donmai.us.example.org/" },
    ],
    ["a page of plain http", { ...FROM_PAGE, url: "http://danbooru.donmai.us/" }],
    ["the extension's own page", { ...FROM_PAGE, url: OPTIONS }],
  ])("is refused from %s, and the port closed", async (_, sender) => {
    const { asked } = stubDanbooru();

    expect(await overPort(SHARE, sender)).toEqual({ heard: [], closed: true });
    expect(asked).toEqual([]);
  });

  it("is refused as a message, which hears no step", async () => {
    const { asked } = stubDanbooru();
    listen();

    const [answer] = await fakeBrowser.runtime.onMessage.trigger(
      SHARE,
      FROM_PAGE as unknown as Browser.runtime.MessageSender,
      () => undefined,
    );

    expect(await answer).toBeUndefined();
    expect(asked).toEqual([]);
  });

  it("leaves another tool's port alone", async () => {
    listen();
    fakePorts(FROM_PAGE);

    const port = browser.runtime.connect({ name: "twitter-nhanced" });
    port.postMessage(SHARE);
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect((port as unknown as { closed: boolean }).closed).toBe(false);
  });

  it("keeps the background script awake while it is under way, and no longer", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const stirred = vi
      .spyOn(promised.runtime, "getPlatformInfo")
      .mockResolvedValue({ os: "win", arch: "x86-64" } as Browser.runtime.PlatformInfo);
    stubDanbooru();
    let answer = (_: typeof SHARED_ON_X) => undefined as unknown;
    vi.mocked(shareOnX).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    listen();
    fakePorts(FROM_PAGE);

    const sharing = askShare({ post: 1002, undo: false }, () => undefined);
    await vi.waitFor(() => expect(shareOnX).toHaveBeenCalled());
    vi.advanceTimersByTime(AWAKE_EVERY * 3);
    expect(stirred).toHaveBeenCalledTimes(3);

    answer(SHARED_ON_X);
    await sharing;
    vi.advanceTimersByTime(AWAKE_EVERY * 3);
    expect(stirred).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});

describe("whether a work is bookmarked, asked by the preview", () => {
  const ASK = { tool: "danbooru-nhanced", ask: "bookmarked", work: "9001" };

  /** What the listener answers `message` from `sender`: undefined where it refuses it. */
  async function answered(message: unknown, sender: object = FROM_PAGE) {
    listen();
    const answers = await fakeBrowser.runtime.onMessage.trigger(
      message,
      sender,
      () => undefined,
    );
    return answers.find((answer) => answer !== undefined);
  }

  it.each([true, false, null])(
    "answers what Pixiv nHanced says of it (%s), and nothing more",
    async (said) => {
      vi.mocked(isBookmarked).mockResolvedValue(said);

      expect(await answered(ASK)).toEqual({ bookmarked: said });
      expect(isBookmarked).toHaveBeenCalledExactlyOnceWith("9001");
    },
  );

  it.each([
    ["a container", "firefox-container-2"],
    ["a private window", "firefox-private"],
  ])("cannot tell a tab of %s, and asks pixiv nothing", async (_, store) => {
    vi.mocked(isBookmarked).mockResolvedValue(true);

    expect(
      await answered(ASK, { ...FROM_PAGE, tab: { id: 7, cookieStoreId: store } }),
    ).toEqual({ bookmarked: null });
    expect(isBookmarked).not.toHaveBeenCalled();
  });

  it.each([
    ["another tool's message", { ...ASK, tool: "pixiv-nhanced" }],
    ["a field too many", { ...ASK, post: 1001 }],
    ["a work as a number", { ...ASK, work: 9001 }],
    ["a work that is no work's", { ...ASK, work: "9001/../../ajax/user/1" }],
    ["a work of 0", { ...ASK, work: "0" }],
  ])("refuses %s", async (_, message) => {
    expect(await answered(message)).toBeUndefined();
    expect(isBookmarked).not.toHaveBeenCalled();
  });

  it.each([
    ["another extension", { ...FROM_PAGE, id: "someone-else@example.org" }],
    ["a page of another site", { ...FROM_PAGE, url: "https://example.org/posts" }],
    ["a page of pixiv", { ...FROM_PAGE, url: "https://www.pixiv.net/artworks/9001" }],
  ])("refuses it from %s", async (_, sender) => {
    expect(await answered(ASK, sender)).toBeUndefined();
    expect(isBookmarked).not.toHaveBeenCalled();
  });

  it("is asked by the page of the work alone, and could not be told where nothing answers", async () => {
    const sendMessage = vi
      .spyOn(promised.runtime, "sendMessage")
      .mockResolvedValueOnce({ bookmarked: true })
      .mockRejectedValueOnce(new Error("Could not establish connection."))
      .mockResolvedValueOnce({ bookmarked: "yes" });

    expect(await askBookmarked(9001)).toBe(true);
    expect(sendMessage).toHaveBeenCalledWith(ASK);
    expect(await askBookmarked(9001)).toBeNull();
    expect(await askBookmarked(9001)).toBeNull();
  });
});
