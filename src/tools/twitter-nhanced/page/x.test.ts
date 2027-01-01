import { describe, expect, it } from "vitest";
import { showPage } from "../../../test/show-page";
import {
  X_PICTURE,
  X_POSTS,
  xListPage,
  xPicturePage,
  xPostPage,
} from "../../../test/x";
import {
  accentOf,
  barOf,
  buttonOf,
  isPressed,
  isSignedOut,
  lastColumnOf,
  lookOf,
  ownStatus,
  postsIn,
} from "./x";

const article = () => {
  const [first] = postsIn(document);
  if (!first) throw new Error("No post on the page.");
  return first;
};

describe("a post's own link", () => {
  it("is the link on its time, on its own page", () => {
    showPage(xPostPage(X_POSTS.fresh));

    expect(ownStatus(article())).toEqual({
      user: "made_up_artist",
      id: "1870000000000000001",
    });
  });

  it("is its own, not the post it quotes", () => {
    showPage(xPostPage(X_POSTS.quoting));

    expect(ownStatus(article())).toEqual({
      user: "stand_in_poster",
      id: "1870000000000000002",
    });
  });

  it("is each post's own in a list", () => {
    showPage(xListPage([X_POSTS.quoting, X_POSTS.fresh]));

    expect(postsIn(document).map(ownStatus)).toEqual([
      { user: "stand_in_poster", id: "1870000000000000002" },
      { user: "made_up_artist", id: "1870000000000000001" },
    ]);
  });

  it("is on X: a link to a post on another site is no post's", () => {
    showPage(xPostPage(X_POSTS.fresh));
    for (const link of article().querySelectorAll("a[href*='/status/']"))
      link.setAttribute("href", `https://example.com${link.getAttribute("href")}`);

    expect(ownStatus(article())).toBeNull();
  });
});

describe("a post's state", () => {
  it("is X's: liked by the like's testid, reposted by the repost's", () => {
    showPage(xListPage([X_POSTS.fresh, X_POSTS.shared]));
    const [fresh, shared] = postsIn(document) as [HTMLElement, HTMLElement];

    expect(isPressed(buttonOf(fresh, "like"))).toBe(false);
    expect(isPressed(buttonOf(fresh, "retweet"))).toBe(false);
    expect(isPressed(buttonOf(shared, "like"))).toBe(true);
    expect(isPressed(buttonOf(shared, "retweet"))).toBe(true);
  });
});

describe("the look of the bar", () => {
  it("is the reply's: its button, what holds its icon and its grey", () => {
    showPage(xPostPage(X_POSTS.shared));

    expect(lookOf(article())).toMatchObject({
      button: "css-175oi2r r-1777fci r-bt1l66",
      face: "css-146c3p1 r-1awozwy r-6koalj",
      colour: "rgb(113, 118, 123)",
    });
  });
});

describe("the last column of the bar", () => {
  /** The button in the last column of each post's bar, by its testid. */
  const last = () =>
    postsIn(document).map((post) =>
      lastColumnOf(barOf(post) as HTMLElement)
        ?.querySelector("button")
        ?.getAttribute("data-testid"),
    );

  it("is the bookmark's on a post's own page, and the like's in a list", () => {
    showPage(xPostPage(X_POSTS.fresh));
    expect(last()).toEqual(["bookmark"]);

    showPage(xListPage([X_POSTS.fresh, X_POSTS.shared]));
    expect(last()).toEqual(["like", "unlike"]);
  });

  it("is the bookmark's of the post beside its picture, and the like's of its replies", () => {
    showPage(xPicturePage(X_PICTURE.post, X_PICTURE.replies));

    expect(last()).toEqual(["bookmark", "like", "like", "like"]);
  });

  it("is the like's in a bar of which nothing grows", () => {
    showPage(xPostPage(X_POSTS.fresh));
    for (const block of barOf(article())?.children ?? [])
      (block as HTMLElement).style.flexGrow = "0";

    expect(last()).toEqual(["like"]);
  });
});

describe("the accent", () => {
  const ORANGE = "rgb(255, 122, 0)";
  const YELLOW = "rgb(255, 212, 0)";

  it("is the one of the line under the timeline's tab", () => {
    showPage(xListPage([X_POSTS.shared], { accent: ORANGE }));
    document.querySelector("aside")?.remove();

    expect(accentOf(document)).toBe(ORANGE);
  });

  it("is the one of a link's words where there is no tab", () => {
    showPage(xPostPage(X_POSTS.shared, { accent: YELLOW }));

    expect(accentOf(document)).toBe(YELLOW);
  });

  it("is the one chosen since, where the page is drawn in another", () => {
    showPage(xListPage([X_POSTS.fresh], { accent: ORANGE }));
    expect(accentOf(document)).toBe(ORANGE);

    for (const element of document.querySelectorAll<HTMLElement>("[style]")) {
      element.style.cssText = element.style.cssText.replaceAll(ORANGE, YELLOW);
    }

    expect(accentOf(document)).toBe(YELLOW);
  });

  it("is none of a post's colours, as the pink of a like, nor any other", () => {
    showPage(xListPage([X_POSTS.shared], { accent: "rgb(1, 2, 3)" }));
    const link = document.createElement("a");
    link.href = "/made_up_artist";
    link.style.color = "rgb(249, 24, 128)";
    document.querySelector("article")?.append(link);

    expect(accentOf(document)).toBeNull();
  });
});

describe("X signed out", () => {
  it("is told by the new client's page, and has no post the tool draws in", () => {
    showPage(xPostPage(X_POSTS.fresh, { signedOut: true }));

    expect(isSignedOut(document)).toBe(true);
    expect(postsIn(document)).toEqual([]);
  });

  it("is not where X is signed in", () => {
    showPage(xPostPage(X_POSTS.fresh));

    expect(isSignedOut(document)).toBe(false);
  });
});
