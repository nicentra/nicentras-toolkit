import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { showPage } from "../../../test/show-page";
import {
  X_POSTS,
  type XBehaviour,
  type XDone,
  type XPost,
  xArticle,
  xListPage,
  xPostPage,
  xScript,
} from "../../../test/x";
import type { Settings } from "../settings";
import { installShareButtons } from "./share-button";

const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

/** A page of the stand-in X with its script, and the tool's buttons in it. */
function onX(
  page: string,
  {
    kept = { linkHost: "x.com", follow: true },
    behaviour = {},
    copy = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined),
  }: {
    kept?: Settings;
    behaviour?: XBehaviour;
    copy?: (text: string) => Promise<void>;
  } = {},
) {
  showPage(page);
  const done: XDone[] = [];
  const stopX = xScript(document, (what) => done.push(what), behaviour);
  const buttons = installShareButtons({ kept, copy, times: { step: 1_000, look: 5 } });
  stops.push(stopX, () => buttons.stop());
  return { done, copy, buttons, kept };
}

const shareButtons = () => [
  ...document.querySelectorAll<HTMLButtonElement>(".tnx-share-button"),
];
/** The first post's share button. */
function firstButton(): HTMLButtonElement {
  const [button] = shareButtons();
  if (!button) throw new Error("No share button.");
  return button;
}
const toast = () => document.querySelector(".tnx-toast");
const says = (words: string) => waitFor(() => expect(toast()).toHaveTextContent(words));

describe("the share button", () => {
  it("is in each post's bar right after its like, once", async () => {
    onX(xListPage([X_POSTS.fresh, X_POSTS.quoting]));

    const bars = [...document.querySelectorAll('article div[role="group"]')];
    expect(shareButtons()).toHaveLength(2);
    for (const bar of bars) {
      const testids = [...bar.children].map(
        (wrapper) =>
          wrapper.querySelector("button")?.getAttribute("data-testid") ??
          (wrapper.querySelector(".tnx-share-button") ? "share" : "other"),
      );
      expect(testids).toEqual([
        "reply",
        "retweet",
        "like",
        "share",
        "bookmark",
        "other",
      ]);
    }
    // X draws again: nothing is added twice.
    document.querySelector("main")?.append(document.createElement("div"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(shareButtons()).toHaveLength(2);
  });

  it("comes to a post X draws later", async () => {
    onX(xListPage([X_POSTS.fresh]));

    const later = new DOMParser().parseFromString(
      xArticle(X_POSTS.shared),
      "text/html",
    );
    document
      .querySelector("main")
      ?.append(
        ...[...later.body.children].map((node) => document.importNode(node, true)),
      );

    await waitFor(() => expect(shareButtons()).toHaveLength(2));
    expect(shareButtons()[1]).toHaveAttribute("aria-pressed", "true");
  });

  it("is pressed where X says the post is liked and reposted, both", () => {
    onX(xListPage([X_POSTS.fresh, X_POSTS.shared, { ...X_POSTS.fresh, liked: true }]));

    expect(shareButtons().map((button) => button.getAttribute("aria-pressed"))).toEqual(
      ["false", "true", "false"],
    );
  });

  it("says what a click does: the poster by name, or the take-back", () => {
    onX(xListPage([X_POSTS.fresh, X_POSTS.shared]));

    expect(
      screen.getByRole("button", {
        name: "Copy the link, like, retweet and follow @made_up_artist",
      }),
    ).toHaveAttribute(
      "title",
      "Copy the link, like, retweet and follow @made_up_artist",
    );
    expect(
      screen.getByRole("button", { name: "Take back the like and the retweet" }),
    ).toBeInTheDocument();
  });

  it("copies the post's link in the click itself, then likes, reposts and follows", async () => {
    const { done, copy } = onX(xPostPage(X_POSTS.quoting), {
      kept: { linkHost: "fixupx.com", follow: true },
    });
    const button = firstButton();

    fireEvent.click(button);
    // Before anything is awaited: the clipboard takes it only in the click.
    expect(copy).toHaveBeenCalledExactlyOnceWith(
      "https://fixupx.com/stand_in_poster/status/1870000000000000002",
    );

    await says("Copied the link, liked, retweeted and followed @stand_in_poster.");
    expect(done.map(({ action }) => action)).toEqual(["like", "repost", "follow"]);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(toast()).toHaveAttribute("role", "status");
  });

  it("takes the like and the repost back on a second click, and copies nothing", async () => {
    const { done, copy } = onX(xPostPage(X_POSTS.fresh));
    const button = firstButton();
    fireEvent.click(button);
    await says("Copied the link, liked, retweeted and followed @made_up_artist.");
    expect(button).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(button);

    await says("Took back the like and the retweet.");
    expect(copy).toHaveBeenCalledOnce();
    expect(done.map(({ action }) => action)).toEqual([
      "like",
      "repost",
      "follow",
      "unlike",
      "unrepost",
    ]);
    expect(button).toHaveAttribute("aria-pressed", "false");
  });

  it("follows X's state: a like and a repost given by hand press it", async () => {
    onX(xPostPage(X_POSTS.fresh));
    const button = firstButton();

    fireEvent.click(screen.getByRole("button", { name: "12 Likes. Like" }));
    fireEvent.click(screen.getByRole("button", { name: "3 reposts. Repost" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Repost" }));

    await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "true"));
  });

  it("does nothing else where the link could not be copied", async () => {
    const { done } = onX(xPostPage(X_POSTS.fresh), {
      copy: () => Promise.reject(new Error("No clipboard.")),
    });

    fireEvent.click(firstButton());

    await says("The link could not be copied, so nothing else was done.");
    expect(done).toEqual([]);
  });

  it("follows nobody, and says so, once the follow is turned off", async () => {
    const { buttons, kept, done } = onX(xPostPage(X_POSTS.fresh));

    kept.follow = false;
    buttons.refresh();

    const button = screen.getByRole("button", {
      name: "Copy the link, like and retweet",
    });
    fireEvent.click(button);
    await says("Copied the link, liked and retweeted.");
    expect(done.map(({ action }) => action)).toEqual(["like", "repost"]);
  });

  it("does not open the post, as a click in it would", () => {
    onX(xListPage([X_POSTS.fresh]));
    const opened = vi.fn();
    document.querySelector("article")?.addEventListener("click", opened);

    fireEvent.click(firstButton());

    expect(opened).not.toHaveBeenCalled();
  });
});

describe("a post of X's whose like is pressed by hand while shared", () => {
  it("is shown not pressed once X takes the like back", async () => {
    const post: XPost = { ...X_POSTS.shared };
    onX(xPostPage(post));
    const button = firstButton();

    fireEvent.click(screen.getByRole("button", { name: "13 Likes. Liked" }));

    await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "false"));
  });
});
