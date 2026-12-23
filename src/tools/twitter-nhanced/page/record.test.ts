import { fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { showPage } from "../../../test/show-page";
import { X_POSTS, type XPost, xListPage, xPostPage, xScript } from "../../../test/x";
import { createRecorder, getSeen } from "../seen";
import { installShareButtons } from "./share-button";

const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

/** Made-up posts of the timeline, each as its bar shows it. */
const LIKED: XPost = { ...X_POSTS.fresh, id: "1870000000000000011", liked: true };
const RETWEETED: XPost = {
  ...X_POSTS.fresh,
  id: "1870000000000000012",
  reposted: true,
};
const QUOTING_LIKED: XPost = { ...X_POSTS.quoting, liked: true };

/** A page of the stand-in Twitter with its script, the tool's buttons and its record. */
function onTwitter(page: string) {
  showPage(page);
  const stopScript = xScript(document, () => undefined);
  const buttons = installShareButtons({
    kept: { linkHost: "x.com", follow: false },
    copy: vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined),
    times: { step: 1_000, look: 5 },
    recorder: createRecorder(),
  });
  stops.push(stopScript, () => buttons.stop());
}

/** What is remembered, by post: liked, retweeted. */
async function remembered(): Promise<Record<string, unknown>> {
  const kept = await fakeBrowser.storage.local.get(null);
  return Object.fromEntries(
    Object.entries(kept).flatMap(([key, value]) => {
      const id = /^twitterNhanced\.seen\.(\d+)$/.exec(key)?.[1];
      if (!id) return [];
      const { liked, retweeted } = value as { liked: boolean; retweeted: boolean };
      return [[id, { liked, retweeted }]];
    }),
  );
}

describe("the record of what the page shows", () => {
  it("writes down a timeline's posts liked or retweeted, and none seen with neither", async () => {
    onTwitter(xListPage([X_POSTS.fresh, LIKED, RETWEETED, X_POSTS.shared]));

    await vi.waitFor(async () =>
      expect(await remembered()).toEqual({
        [LIKED.id]: { liked: true, retweeted: false },
        [RETWEETED.id]: { liked: false, retweeted: true },
        [X_POSTS.shared.id]: { liked: true, retweeted: true },
      }),
    );
  });

  it("writes down a post that quotes another, and not the post it quotes", async () => {
    onTwitter(xListPage([QUOTING_LIKED]));

    await vi.waitFor(async () =>
      expect(await remembered()).toEqual({
        [QUOTING_LIKED.id]: { liked: true, retweeted: false },
      }),
    );
    expect(await getSeen(X_POSTS.quoting.quotes.id)).toBeNull();
  });

  it("writes down a like given by hand within the second, and its undoing", async () => {
    onTwitter(xPostPage(X_POSTS.fresh));
    const like = () =>
      document.querySelector<HTMLElement>(
        'button[data-testid="like"], button[data-testid="unlike"]',
      );
    // The page's first look, written at once: nothing seen.
    await new Promise((resolve) => setTimeout(resolve, 20));

    fireEvent.click(like() as HTMLElement);

    await vi.waitFor(
      async () =>
        expect(await getSeen(X_POSTS.fresh.id)).toMatchObject({
          liked: true,
          retweeted: false,
        }),
      { timeout: 1_500 },
    );

    fireEvent.click(like() as HTMLElement);

    await vi.waitFor(async () => expect(await getSeen(X_POSTS.fresh.id)).toBeNull(), {
      timeout: 1_500,
    });
  });

  it("writes down the share button's own steps at once", async () => {
    onTwitter(xPostPage(X_POSTS.fresh));
    await vi.waitFor(() =>
      expect(document.querySelector(".tnx-share-button")).not.toBeNull(),
    );
    // The page's first look takes the second's write.
    await new Promise((resolve) => setTimeout(resolve, 20));
    const set = vi.spyOn(fakeBrowser.storage.local, "set");

    fireEvent.click(document.querySelector(".tnx-share-button") as HTMLElement);

    // Before the second is up.
    await vi.waitFor(
      async () =>
        expect(await getSeen(X_POSTS.fresh.id)).toMatchObject({
          liked: true,
          retweeted: true,
        }),
      { timeout: 500 },
    );
    expect(set).toHaveBeenCalled();
  });

  it("writes nothing where Twitter is signed out", async () => {
    // The classic client signed out: its posts, and its "Log in" button.
    onTwitter(
      xListPage([LIKED, X_POSTS.shared]).replace(
        "<main>",
        '<a data-testid="loginButton" href="/login">Log in</a><main>',
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(await remembered()).toEqual({});
  });
});
