import { afterEach, describe, expect, it } from "vitest";
import { browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import {
  PIXIV_OTHER_WORK,
  PIXIV_WORK,
  type PixivStandIn,
  standInPixiv,
} from "../../../test/pixiv";
import { showPixiv } from "../../../test/pixiv-page";
import { DEFAULTS } from "../settings";
import { listenToBackground } from "./asked";

const TIMES = { step: 1_000, look: 5, ask: 10, again: 100 };
const FROM_BACKGROUND = {
  id: fakeBrowser.runtime.id,
  url: `${browser.runtime.getURL("/")}_generated_background_page.html`,
};
const SHARE = { tool: "pixiv-nhanced", ask: "share", id: String(PIXIV_WORK.id) };

let stop: () => void = () => undefined;
afterEach(() => stop());

/** The work's page of the stand-in pixiv, its script, and the page's listener. */
function onPixiv({
  pixiv = standInPixiv(),
  signedIn = true,
  follow = true,
  shownTime = 200,
}: {
  pixiv?: PixivStandIn;
  signedIn?: boolean;
  follow?: boolean;
  shownTime?: number;
} = {}) {
  const stopScript = showPixiv(pixiv, { signedIn });
  const stopListening = listenToBackground({
    kept: { ...DEFAULTS, follow },
    times: TIMES,
    shownTime,
  });
  stop = () => {
    stopListening();
    stopScript();
  };
  return pixiv;
}

/** What the page answers `message` from `sender`, or undefined where it takes none. */
async function asked(message: unknown, sender: object = FROM_BACKGROUND) {
  const answers = await fakeBrowser.runtime.onMessage.trigger(
    message,
    sender,
    () => undefined,
  );
  return answers.find((answer) => answer !== undefined);
}

describe("the page asked by the background script", () => {
  it("shares the work, by the settings kept", async () => {
    const pixiv = onPixiv({ follow: false });

    expect(await asked(SHARE)).toEqual({
      shared: { bookmark: "done", follow: "off", artist: PIXIV_WORK.userName },
    });
    expect(pixiv.done).toEqual([{ action: "bookmark", id: PIXIV_WORK.id }]);
  });

  it("follows the artist where the settings say so", async () => {
    const pixiv = onPixiv();

    expect(await asked(SHARE)).toEqual({
      shared: { bookmark: "done", follow: "done", artist: PIXIV_WORK.userName },
    });
    expect(pixiv.following).toContain(PIXIV_WORK.userId);
  });

  it("follows the artist alone where that is asked, whatever the settings say", async () => {
    const pixiv = onPixiv({ follow: false });

    expect(await asked({ ...SHARE, ask: "follow" })).toEqual({
      shared: { bookmark: "off", follow: "done", artist: PIXIV_WORK.userName },
    });
    expect(pixiv.done).toEqual([{ action: "follow", userId: PIXIV_WORK.userId }]);
  });

  it("takes the share back, and unfollows nobody", async () => {
    const pixiv = onPixiv();
    await asked(SHARE);

    expect(await asked({ ...SHARE, ask: "undo" })).toEqual({
      undone: { bookmark: "done" },
    });
    expect(pixiv.following).toContain(PIXIV_WORK.userId);
  });

  it("says pixiv is signed out, and does nothing", async () => {
    const pixiv = onPixiv({ signedIn: false });

    expect(await asked(SHARE)).toEqual({ shared: { signedOut: true } });
    expect(pixiv.done).toEqual([]);
  });

  it("says pixiv did not show the work, where it shows another", async () => {
    const pixiv = onPixiv();

    expect(await asked({ ...SHARE, id: String(PIXIV_OTHER_WORK.id) })).toEqual({
      notShown: true,
    });
    expect(pixiv.done).toEqual([]);
  });

  it.each([
    ["another tool's message", { ...SHARE, tool: "twitter-nhanced" }],
    ["a kind it does not know", { ...SHARE, ask: "unfollow" }],
    ["a field too many", { ...SHARE, follow: false }],
    ["an id that is no work's", { ...SHARE, id: "9001/bookmarks" }],
    ["an id as a number", { ...SHARE, id: PIXIV_WORK.id }],
  ])("takes no %s", async (_, message) => {
    const pixiv = onPixiv();

    expect(await asked(message)).toBeUndefined();
    expect(pixiv.done).toEqual([]);
  });

  it.each([
    ["another extension", { ...FROM_BACKGROUND, id: "someone-else@example.org" }],
    [
      "a content script of its own",
      { ...FROM_BACKGROUND, url: "https://www.pixiv.net/", tab: { id: 3 } },
    ],
    [
      "a page of its own in a tab",
      {
        ...FROM_BACKGROUND,
        url: browser.runtime.getURL("/options.html"),
        tab: { id: 4 },
      },
    ],
    ["a sender with no page", { id: FROM_BACKGROUND.id }],
  ])("takes nothing from %s", async (_, sender) => {
    const pixiv = onPixiv();

    expect(await asked(SHARE, sender)).toBeUndefined();
    expect(pixiv.done).toEqual([]);
  });
});
