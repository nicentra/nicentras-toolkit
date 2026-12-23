import { afterEach, describe, expect, it } from "vitest";
import { browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { showPage } from "../../../test/show-page";
import { X_POSTS, type XDone, xPostPage, xScript } from "../../../test/x";
import { createRecorder, getSeen, type Recorder } from "../seen";
import { DEFAULTS } from "../settings";
import { listenToBackground } from "./asked";

const TIMES = { step: 1_000, look: 5 };
const FROM_BACKGROUND = {
  id: fakeBrowser.runtime.id,
  url: `${browser.runtime.getURL("/")}_generated_background_page.html`,
};
const SHARE = { tool: "twitter-nhanced", ask: "share", id: X_POSTS.fresh.id };

let stop: () => void = () => undefined;
afterEach(() => stop());

/** The post's page of the stand-in X, its script, and the page's listener. */
function onX({
  signedOut = false,
  follow = true,
  shownTime = 200,
  recorder,
}: {
  signedOut?: boolean;
  follow?: boolean;
  shownTime?: number;
  recorder?: Recorder;
} = {}) {
  showPage(xPostPage(X_POSTS.fresh, { signedOut }));
  const done: XDone[] = [];
  const stopScript = xScript(document, (what) => done.push(what));
  const stopListening = listenToBackground({
    kept: { ...DEFAULTS, follow },
    times: TIMES,
    shownTime,
    recorder,
  });
  stop = () => {
    stopListening();
    stopScript();
  };
  return { done };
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
  it("shares the post, by the settings kept", async () => {
    const { done } = onX({ follow: false });

    expect(await asked(SHARE)).toEqual({
      shared: {
        signedOut: false,
        like: "done",
        repost: "done",
        follow: "off",
        name: "made_up_artist",
      },
    });
    expect(done.map(({ action }) => action)).toEqual(["like", "repost"]);
  });

  it("takes the share back", async () => {
    onX();
    await asked(SHARE);

    expect(await asked({ ...SHARE, ask: "undo" })).toEqual({
      undone: { signedOut: false, like: "done", repost: "done" },
    });
  });

  it("writes down what it did before it answers, whatever the batch would wait for", async () => {
    // A batch that would not be written within the test.
    onX({ recorder: createRecorder({ every: 60_000 }) });

    await asked(SHARE);
    expect(await getSeen(X_POSTS.fresh.id)).toMatchObject({
      liked: true,
      retweeted: true,
    });

    await asked({ ...SHARE, ask: "undo" });
    expect(await getSeen(X_POSTS.fresh.id)).toBeNull();
  });

  it("says X is signed out, and clicks nothing", async () => {
    const { done } = onX({ signedOut: true });

    expect(await asked(SHARE)).toEqual({ shared: { signedOut: true } });
    expect(done).toEqual([]);
  });

  it("says X did not show the post, where it shows another", async () => {
    const { done } = onX();

    expect(await asked({ ...SHARE, id: X_POSTS.shared.id })).toEqual({
      notShown: true,
    });
    expect(done).toEqual([]);
  });

  it.each([
    ["another tool's message", { ...SHARE, tool: "danbooru-nhanced" }],
    ["a kind it does not know", { ...SHARE, ask: "follow" }],
    ["a field too many", { ...SHARE, user: "made_up_artist" }],
    ["an id that is no post's", { ...SHARE, id: "1/likes" }],
  ])("takes no %s", async (_, message) => {
    const { done } = onX();

    expect(await asked(message)).toBeUndefined();
    expect(done).toEqual([]);
  });

  it.each([
    ["another extension", { ...FROM_BACKGROUND, id: "someone-else@example.org" }],
    [
      "a content script of its own",
      { ...FROM_BACKGROUND, url: "https://x.com/home", tab: { id: 3 } },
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
    const { done } = onX();

    expect(await asked(SHARE, sender)).toBeUndefined();
    expect(done).toEqual([]);
  });
});
