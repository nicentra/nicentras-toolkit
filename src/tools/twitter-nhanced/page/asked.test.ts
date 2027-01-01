import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../../test/browser";
import { resourceTimings } from "../../../test/resource-timings";
import { showPage } from "../../../test/show-page";
import {
  X_POSTS,
  type XBehaviour,
  type XDone,
  type XPost,
  xArticle,
  xPostPage,
  xScript,
} from "../../../test/x";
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
/** What the page tells the background script of itself. */
let told: unknown[] = [];
beforeEach(() => {
  told = [];
  vi.spyOn(promised.runtime, "sendMessage").mockImplementation(async (message) => {
    told.push(message);
  });
});
afterEach(() => {
  stop();
  history.replaceState(null, "", "/");
});

/** The post's page of the stand-in X, its script, and the page's listener. */
function onX({
  signedOut = false,
  follow = true,
  shownTime = 200,
  recorder,
  behaviour,
  read,
}: {
  signedOut?: boolean;
  follow?: boolean;
  shownTime?: number;
  recorder?: Recorder;
  behaviour?: XBehaviour;
  /** The post X has at an address, where it goes there without a load. */
  read?: (path: string) => XPost;
} = {}) {
  showPage(xPostPage(X_POSTS.fresh, { signedOut }));
  const done: XDone[] = [];
  const stopScript = xScript(
    document,
    (what) => done.push(what),
    { goes: !!read, ...behaviour },
    async (path) => (read ? xArticle(read(path), { current: true }) : null),
  );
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

  it("writes down each step as it is done, not once all are", async () => {
    onX({ recorder: createRecorder(), behaviour: { never: ["repost"] } });

    const sharing = asked(SHARE);
    await expect
      .poll(() => getSeen(X_POSTS.fresh.id), { interval: 5 })
      .toMatchObject({ liked: true, retweeted: false });
    // X never says that the retweet is done: the share is not through yet.
    expect(await Promise.race([sharing, Promise.resolve("still at it")])).toBe(
      "still at it",
    );

    expect(await sharing).toMatchObject({ shared: { like: "done", repost: "slow" } });
  });

  it("tells the background script of each step as it begins, by its name alone", async () => {
    onX();

    await asked(SHARE);
    const begins = (step: string) => ({ tool: "twitter-nhanced", begins: step });
    expect(told).toEqual([begins("like"), begins("repost"), begins("follow")]);

    told = [];
    await asked({ ...SHARE, ask: "undo" });
    expect(told).toEqual([begins("like"), begins("repost")]);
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

describe("the page asked to go to a post", () => {
  const GO = { ...SHARE, ask: "go", id: X_POSTS.shared.id };
  const at = (path: string) => () => {
    expect(location.pathname).toBe(path);
    return X_POSTS.shared;
  };

  it("goes there without a load, and shares it there", async () => {
    const { done } = onX({ read: at(`/i/status/${X_POSTS.shared.id}`) });

    expect(await asked(GO)).toBe(true);
    expect(await asked({ ...GO, ask: "undo" })).toEqual({
      undone: { signedOut: false, like: "done", repost: "done" },
    });
    expect(done).toEqual([
      { action: "unlike", id: X_POSTS.shared.id },
      { action: "unrepost", id: X_POSTS.shared.id },
    ]);
  });

  it("stays where it shows the post already", async () => {
    onX();

    expect(await asked({ ...GO, id: X_POSTS.fresh.id })).toBe(true);
    expect(location.pathname).toBe("/");
  });

  it.each([
    ["X does not follow the address", undefined],
    ["X shows another post at the address", () => X_POSTS.quoting],
  ])("says no where %s, whatever the address says", async (_, read) => {
    onX({ read, shownTime: 50 });

    expect(await asked(GO)).toBe(false);
  });

  it("says no where X is signed out", async () => {
    onX({ signedOut: true });

    expect(await asked(GO)).toBe(false);
    expect(location.pathname).toBe("/");
  });
});

describe("the page asked whether X has answered", () => {
  const SETTLED = { ...SHARE, ask: "settled" };
  const API = "https://x.com/i/api";

  it("says so once each request of what it did was answered, and not before", async () => {
    const { answers, observed } = resourceTimings();
    onX();
    await asked(SHARE);
    const over = vi.fn();
    const settled = asked(SETTLED).then(over);

    answers(`${API}/graphql/made-up/FavoriteTweet`, `${API}/graphql/made-up/Likes`);
    answers(`${API}/graphql/made-up/CreateRetweet`);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(over).not.toHaveBeenCalled();

    answers(`${API}/1.1/friendships/create.json`);
    await settled;
    expect(over).toHaveBeenCalledExactlyOnceWith(true);
    // Nothing more is noted of the page.
    expect(observed()).toBe(0);
  });

  it("says so at once where nothing was asked of X", async () => {
    resourceTimings();
    onX();
    expect(await asked(SETTLED)).toBe(true);

    onX({ follow: false });
    await asked({ ...SHARE, ask: "undo" });
    expect(await asked(SETTLED)).toBe(true);
  });
});
