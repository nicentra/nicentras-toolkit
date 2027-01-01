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
    step = 1_000,
    copy = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined),
  }: {
    kept?: Settings;
    behaviour?: XBehaviour;
    /** How long X may take to answer, in ms. */
    step?: number;
    copy?: (text: string) => Promise<void>;
  } = {},
) {
  showPage(page);
  const done: XDone[] = [];
  const stopX = xScript(document, (what) => done.push(what), behaviour);
  const buttons = installShareButtons({ kept, copy, times: { step, look: 5 } });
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
/** Every words the toast says from now on, in the order they come. */
function heard(): string[] {
  const words: string[] = [];
  const observer = new MutationObserver(() => {
    const said = toast()?.textContent;
    if (said && said !== words.at(-1)) words.push(said);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  stops.push(() => observer.disconnect());
  return words;
}
const says = (words: string | RegExp) =>
  waitFor(() => expect(toast()).toHaveTextContent(words));

describe("the share button", () => {
  it("is in each post's bar right before the group at its right end, in the block before that, once", async () => {
    onX(xListPage([X_POSTS.fresh, X_POSTS.shared]));

    const bars = [...document.querySelectorAll('article div[role="group"]')];
    expect(shareButtons()).toHaveLength(2);
    const names = (bar: Element) =>
      [...bar.children].map((block) =>
        [...block.querySelectorAll("button")].map(
          (button) =>
            button.getAttribute("data-testid") ??
            (button.matches(".tnx-share-button")
              ? "share"
              : button.getAttribute("aria-label")),
        ),
      );
    // X lays its own blocks out, and has one more to lay out for nothing.
    expect(bars.map(names)).toEqual([
      [
        ["reply"],
        ["retweet"],
        ["like", "share"],
        ["Grok"],
        ["bookmark"],
        ["Share post"],
      ],
      [["reply"], ["unretweet"], ["unlike", "share"], ["bookmark"], ["Share post"]],
    ]);
    // X draws again: nothing is added twice.
    document.querySelector("main")?.append(document.createElement("div"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(shareButtons()).toHaveLength(2);

    // On the post's own page that group is "Share post" alone.
    onX(xPostPage(X_POSTS.fresh));
    const [bar] = document.querySelectorAll('article div[role="group"]');
    expect(bar && names(bar)).toEqual([
      ["reply"],
      ["retweet"],
      ["like"],
      ["bookmark", "share"],
      ["Share post"],
    ]);
  });

  it("is as large as X's own icons", () => {
    onX(xPostPage(X_POSTS.fresh));
    const reply = document.querySelector<SVGElement>('[data-testid="reply"] svg');
    if (reply) reply.style.width = "22.5px";
    document.querySelector(".tnx-share")?.remove();

    return waitFor(() =>
      expect(firstButton().style.getPropertyValue("--tnx-size")).toBe("22.5px"),
    );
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

  it("says each step as it begins, and what came of it in its place", async () => {
    onX(xPostPage(X_POSTS.fresh), { behaviour: { after: 20 } });
    const words = heard();

    fireEvent.click(firstButton());
    await says("Copied the link, liked, retweeted and followed @made_up_artist.");
    fireEvent.click(firstButton());
    await says("Took back the like and the retweet.");

    expect(words).toEqual([
      "Copied the link. Liking…",
      "Retweeting…",
      "Following @made_up_artist…",
      "Copied the link, liked, retweeted and followed @made_up_artist.",
      "Taking back the like…",
      "Taking back the retweet…",
      "Took back the like and the retweet.",
    ]);
    expect(document.querySelectorAll(".tnx-toast")).toHaveLength(1);
  });

  it("says with the first step that is left that the link is copied", async () => {
    onX(xPostPage({ ...X_POSTS.fresh, liked: true }), { behaviour: { after: 20 } });
    const words = heard();

    fireEvent.click(firstButton());
    await says(/^Copied the link, retweeted/);

    expect(words[0]).toBe("Copied the link. Retweeting…");
  });

  it("has a look of its own for a share that fell short, and none for one that was so already", async () => {
    onX(xPostPage(X_POSTS.fresh), { behaviour: { never: ["repost"] }, step: 50 });
    fireEvent.click(firstButton());
    await says(/Not retweeted: Twitter did not answer in time\./);
    expect(toast()).toHaveClass("tnx-failed");
  });

  it("looks the same where the poster was followed already", async () => {
    onX(xPostPage(X_POSTS.fresh), { behaviour: { following: ["made_up_artist"] } });
    fireEvent.click(firstButton());
    await says(/You follow @made_up_artist already\./);
    expect(toast()).not.toHaveClass("tnx-failed");
  });

  it("is drawn in the accent of the page, and so is the toast once that was changed", async () => {
    const accent = () =>
      ["--tnx-accent", "--tnx-on-accent"].map((name) =>
        document.documentElement.style.getPropertyValue(name),
      );
    onX(xListPage([X_POSTS.fresh], { accent: "rgb(249, 24, 128)" }));
    expect(accent()).toEqual(["rgb(249, 24, 128)", "#fff"]);

    // The owner chooses another for their X, whose page draws itself anew.
    const line = document.querySelector<HTMLElement>('[role="tab"] div');
    if (line) line.style.backgroundColor = "rgb(255, 212, 0)";
    fireEvent.click(firstButton());
    await says(/^Copied the link/);

    // Nobody reads white words on yellow.
    expect(accent()).toEqual(["rgb(255, 212, 0)", "rgb(15, 20, 25)"]);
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
    expect(toast()).toHaveClass("tnx-failed");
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
