import { afterEach, describe, expect, it, vi } from "vitest";
import { showPage } from "../../../test/show-page";
import {
  X_POSTS,
  type XBehaviour,
  type XDone,
  type XPost,
  xPostPage,
  xScript,
} from "../../../test/x";
import { share, type Times, undo } from "./steps";

/** Quick, as the stand-in answers at once. */
const TIMES: Times = { step: 1_000, look: 5 };

let stop: () => void = () => undefined;
afterEach(() => {
  stop();
  vi.useRealTimers();
});

/** A post's page of the stand-in X, with its script; what X did is written down. */
function onX(post: XPost, behaviour: XBehaviour = {}, { signedOut = false } = {}) {
  showPage(xPostPage(post, { signedOut }));
  const done: XDone[] = [];
  stop = xScript(document, (what) => done.push(what), behaviour);
  const article = document.querySelector("article");
  if (!article) throw new Error("No post on the page.");
  return { article, done };
}

const menus = () => document.querySelectorAll('[role="menu"]').length;

describe("sharing a post", () => {
  it("likes it, reposts it and follows the poster, through X's own controls", async () => {
    const { article, done } = onX(X_POSTS.fresh);

    expect(await share(article, { follows: true }, TIMES)).toEqual({
      signedOut: false,
      like: "done",
      repost: "done",
      follow: "done",
      name: "made_up_artist",
    });
    expect(done).toEqual([
      { action: "like", id: X_POSTS.fresh.id },
      { action: "repost", id: X_POSTS.fresh.id },
      { action: "follow", user: "made_up_artist" },
    ]);
    expect(menus()).toBe(0);
  });

  it("reposts, and never quotes", async () => {
    const { article, done } = onX(X_POSTS.fresh);

    await share(article, { follows: false }, TIMES);

    expect(done.map(({ action }) => action)).not.toContain("quote");
  });

  it("does nothing that is done already, and closes the menu it looked in", async () => {
    const { article, done } = onX(X_POSTS.shared, { following: ["made_up_artist"] });

    expect(await share(article, { follows: true }, TIMES)).toEqual({
      signedOut: false,
      like: "already",
      repost: "already",
      follow: "already",
      name: "made_up_artist",
    });
    expect(done).toEqual([]);
    expect(menus()).toBe(0);
  });

  it("does each step that is not done yet: a post liked by hand is reposted", async () => {
    const { article, done } = onX({ ...X_POSTS.fresh, liked: true });

    const shared = await share(article, { follows: true }, TIMES);

    expect(shared).toMatchObject({ like: "already", repost: "done", follow: "done" });
    expect(done.map(({ action }) => action)).toEqual(["repost", "follow"]);
  });

  it("follows nobody where the follow is turned off, and names the poster by the post's link", async () => {
    const { article, done } = onX(X_POSTS.fresh);

    expect(await share(article, { follows: false }, TIMES)).toEqual({
      signedOut: false,
      like: "done",
      repost: "done",
      follow: "off",
      name: "made_up_artist",
    });
    expect(done.map(({ action }) => action)).toEqual(["like", "repost"]);
  });

  it("follows the poster of the post, not of a post it quotes", async () => {
    const { article, done } = onX(X_POSTS.quoting);

    await share(article, { follows: true }, TIMES);

    expect(done).toContainEqual({ action: "follow", user: "stand_in_poster" });
    expect(done).toContainEqual({ action: "like", id: X_POSTS.quoting.id });
  });

  it("goes on where X does not answer a step in time, and says which", async () => {
    const { article, done } = onX(X_POSTS.fresh, { never: ["like"] });

    const shared = await share(article, { follows: true }, { step: 100, look: 5 });

    expect(shared).toMatchObject({ like: "slow", repost: "done", follow: "done" });
    expect(done.map(({ action }) => action)).toEqual(["repost", "follow"]);
  });

  it("does not wait for X to show a like before it retweets, nor for the retweet before it follows, and says each as it is done", async () => {
    // X says that a step is done 60 ms after it was clicked.
    const { article } = onX(X_POSTS.fresh, { after: 60 });
    const said: string[] = [];

    const shared = await share(
      article,
      {
        follows: true,
        begins: (step) => said.push(`begins ${step}`),
        done: (step) => said.push(`${step} done`),
      },
      TIMES,
    );

    expect(shared).toMatchObject({ like: "done", repost: "done", follow: "done" });
    expect(said).toEqual([
      "begins like",
      "begins repost",
      "begins follow",
      "like done",
      "repost done",
      "follow done",
    ]);
  });

  it("opens one menu at a time: the poster's once the retweet's is gone", async () => {
    // Each menu opens and closes a timer after the click.
    const { article, done } = onX(X_POSTS.fresh, { waits: ["timer"] });
    const open: Record<string, number> = {};
    const begins = (step: string) => {
      open[step] = menus();
    };

    const shared = await share(article, { follows: true, begins }, TIMES);

    expect(shared).toMatchObject({ like: "done", repost: "done", follow: "done" });
    expect(open).toEqual({ like: 0, repost: 0, follow: 0 });
    expect(done.map(({ action }) => action)).toEqual(["like", "repost", "follow"]);
  });

  it("does not wait for a menu whose page is slowed down to close: the next frame closes it and opens the poster's", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    // A frame every 4 seconds, as Firefox has them in a page that is not shown.
    vi.stubGlobal("requestAnimationFrame", (frame: () => void) =>
      setTimeout(frame, 4_000),
    );
    const { article } = onX(X_POSTS.fresh, { waits: ["frame"] });
    const from = Date.now();
    const begun: Record<string, number> = {};

    const sharing = share(article, {
      follows: true,
      begins: (step) => {
        begun[step] = Date.now() - from;
      },
    });
    await vi.advanceTimersByTimeAsync(30_000);

    expect(await sharing).toMatchObject({
      like: "done",
      repost: "done",
      follow: "done",
    });
    // The retweet's menu opens after 4 seconds, and closes after 8.
    expect(begun.follow).toBeLessThan(5_000);
  });

  it("says a follow X did not answer was not done", async () => {
    const { article } = onX(X_POSTS.fresh, { never: ["follow"] });

    const shared = await share(article, { follows: true }, { step: 150, look: 5 });

    expect(shared).toMatchObject({ like: "done", repost: "done", follow: "slow" });
    expect(menus()).toBe(0);
  });

  it("goes on where a control of X's is not there", async () => {
    const { article, done } = onX(X_POSTS.fresh);
    article.querySelector('[data-testid="retweet"]')?.remove();

    const shared = await share(article, { follows: true }, TIMES);

    expect(shared).toMatchObject({ like: "done", repost: "missing", follow: "done" });
    expect(done.map(({ action }) => action)).toEqual(["like", "follow"]);
  });

  it("clicks nothing where X is signed out", async () => {
    const { article, done } = onX(X_POSTS.fresh, {}, { signedOut: true });

    expect(await share(article, { follows: true }, TIMES)).toEqual({ signedOut: true });
    expect(done).toEqual([]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe("taking a share back", () => {
  it("takes back the like and the repost, and leaves the follow", async () => {
    const { article, done } = onX(X_POSTS.shared, { following: ["made_up_artist"] });

    expect(await undo(article, TIMES)).toEqual({
      signedOut: false,
      like: "done",
      repost: "done",
    });
    expect(done).toEqual([
      { action: "unlike", id: X_POSTS.shared.id },
      { action: "unrepost", id: X_POSTS.shared.id },
    ]);
    expect(menus()).toBe(0);
  });

  it("takes back nothing that is not there", async () => {
    const { article, done } = onX({ ...X_POSTS.fresh, reposted: true });

    expect(await undo(article, TIMES)).toEqual({
      signedOut: false,
      like: "already",
      repost: "done",
    });
    expect(done.map(({ action }) => action)).toEqual(["unrepost"]);
  });

  it("clicks nothing where X is signed out", async () => {
    const { article, done } = onX(X_POSTS.shared, {}, { signedOut: true });

    expect(await undo(article, TIMES)).toEqual({ signedOut: true });
    expect(done).toEqual([]);
  });
});
