import { beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { AWAKE_EVERY } from "@/background/awake";
import contentScript from "../../entrypoints/pixiv-nhanced.content";
import { promised } from "../../test/browser";
import { fakePorts } from "../../test/ports";
import { askFollow, type FollowStep, fromPixiv, listen } from "./follow";
import { followOnPixiv, type OnPixiv } from "./on-pixiv";

vi.mock("./on-pixiv", () => ({ followOnPixiv: vi.fn() }));

const FROM_PAGE = {
  id: fakeBrowser.runtime.id,
  url: "https://www.pixiv.net/bookmark_new_illust.php",
  tab: { id: 7, cookieStoreId: "firefox-default" },
};
const FOLLOW = { tool: "pixiv-nhanced", ask: "follow", work: "9101" };
const followed = (follow: "done" | "already" | "missing" | "slow"): OnPixiv => ({
  shared: { bookmark: "off", follow, artist: "Made-up Painter" },
});

beforeEach(() => {
  vi.mocked(followOnPixiv).mockReset().mockResolvedValue(followed("done"));
});

/** Ask from a page of `sender`'s for a follow: what came of it, and the steps heard. */
async function asked(sender: object = FROM_PAGE) {
  listen();
  fakePorts(sender);
  const steps: FollowStep[] = [];
  const end = await askFollow("9101", (step) => steps.push(step));
  return { end, steps };
}

/**
 * Send `message` on a port of the name `name`: what came back, and whether it
 * was closed, once either has come about. Where `nothing` is to come, that is
 * said after 20 ms: a message and its answer take a turn of the event loop
 * each, and a slower machine could only miss an answer, never make one up.
 */
async function overPort(
  message: unknown,
  { sender = FROM_PAGE as object, name = "pixiv-nhanced", nothing = false } = {},
) {
  listen();
  fakePorts(sender);
  const port = browser.runtime.connect({ name });
  const heard: unknown[] = [];
  let closed = false;
  port.onMessage.addListener((said: unknown) => heard.push(said));
  port.onDisconnect.addListener(() => {
    closed = true;
  });
  port.postMessage(message);
  if (nothing) await new Promise((resolve) => setTimeout(resolve, 20));
  else await vi.waitFor(() => expect(closed || heard.length > 0).toBe(true));
  return { heard, closed };
}

describe("a follow asked from the preview", () => {
  it("is done through the work's page, and says what came of it", async () => {
    expect(await asked()).toEqual({ end: "done", steps: [] });
    expect(followOnPixiv).toHaveBeenCalledExactlyOnceWith("9101", expect.anything());
  });

  it("says that it waits for a share before it, and when its turn comes", async () => {
    vi.mocked(followOnPixiv).mockImplementation(async (_, turn) => {
      turn?.waiting?.();
      await new Promise((resolve) => setTimeout(resolve, 5));
      turn?.begins?.();
      return followed("already");
    });

    expect(await asked()).toEqual({ end: "already", steps: ["waiting", "begins"] });
  });

  it.each<[string, OnPixiv]>([
    ["slow", { slow: true }],
    ["noLeave", { noLeave: true }],
    ["unshown", { notShown: true }],
    ["unshown", { shared: { gone: true } }],
    ["signedOut", { shared: { signedOut: true } }],
    ["missing", followed("missing")],
  ])("says what stood in the way: %s", async (end, came) => {
    vi.mocked(followOnPixiv).mockResolvedValue(came);

    expect((await asked()).end).toBe(end);
  });

  it("says that it failed, and nothing of the error", async () => {
    vi.mocked(followOnPixiv).mockRejectedValue(new Error("a detail of the browser's"));

    expect(await overPort(FOLLOW)).toMatchObject({ heard: [{ end: "failed" }] });
  });

  it("keeps the background script awake meanwhile", async () => {
    vi.useFakeTimers();
    try {
      const calls = vi.spyOn(promised.runtime, "getPlatformInfo");
      vi.mocked(followOnPixiv).mockReturnValue(new Promise(() => undefined));
      listen();
      fakePorts(FROM_PAGE);
      void askFollow("9101", () => undefined);

      await vi.advanceTimersByTimeAsync(AWAKE_EVERY * 3 + 10);

      expect(calls.mock.calls.length).toBeGreaterThanOrEqual(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["firefox-container-2", "firefox-private", undefined])(
    "does nothing for a tab of another cookie store (%s), and says so",
    async (cookieStoreId) => {
      const sender = { ...FROM_PAGE, tab: { id: 7, cookieStoreId } };

      expect((await asked(sender)).end).toBe("store");
      expect(followOnPixiv).not.toHaveBeenCalled();
    },
  );

  it("is at an end where the background script is gone", async () => {
    // Nobody listens: the port is closed from the other end.
    const ports = fakePorts(FROM_PAGE);
    const end = askFollow("9101", () => undefined);
    ports.made[0]?.[1].disconnect();

    expect(await end).toBe("failed");
  });
});

describe("the background's answer over the port", () => {
  it.each([
    ["another tool's message", { ...FOLLOW, tool: "danbooru-nhanced" }],
    ["a kind it does not know", { ...FOLLOW, ask: "share" }],
    ["a field too many", { ...FOLLOW, undo: false }],
    ["an id that is no work's", { ...FOLLOW, work: "9101/../1" }],
    ["an id as a number", { ...FOLLOW, work: 9101 }],
    ["no object", "follow"],
    ["nothing", null],
  ])("refuses %s", async (_, message) => {
    expect(await overPort(message)).toEqual({ heard: [], closed: true });
    expect(followOnPixiv).not.toHaveBeenCalled();
  });

  it.each([
    ["another extension", { ...FROM_PAGE, id: "someone-else@example.org" }],
    ["a page of another site", { ...FROM_PAGE, url: "https://example.org/" }],
    [
      "a site that only begins like pixiv",
      { ...FROM_PAGE, url: "https://www.pixiv.net.example.org/" },
    ],
    ["another host of pixiv's", { ...FROM_PAGE, url: "https://accounts.pixiv.net/" }],
    ["a page of plain http", { ...FROM_PAGE, url: "http://www.pixiv.net/" }],
    [
      "a page of the extension's own",
      { ...FROM_PAGE, url: browser.runtime.getURL("/options.html") },
    ],
    ["a sender with no page", { id: FROM_PAGE.id }],
  ])("refuses a port from %s", async (_, sender) => {
    expect(await overPort(FOLLOW, { sender })).toEqual({ heard: [], closed: true });
    expect(followOnPixiv).not.toHaveBeenCalled();
  });

  it("leaves another tool's port alone", async () => {
    const other = { name: "danbooru-nhanced", nothing: true };
    expect(await overPort(FOLLOW, other)).toEqual({ heard: [], closed: false });
  });

  it("answers every page the content script runs on", () => {
    const { matches } = contentScript;
    const pages = Array.isArray(matches) ? matches : [];

    expect(pages).not.toEqual([]);
    for (const match of pages)
      expect(fromPixiv({ id: FROM_PAGE.id, url: match.replaceAll("*", "x") })).toBe(
        true,
      );
  });
});
