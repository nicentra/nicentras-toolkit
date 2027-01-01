import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../../../test/browser";
import { postsPage, showDanbooru } from "../../../../test/danbooru";
import { danbooruApi } from "../../../../test/danbooru-api";
import { stubDanbooru } from "../../../../test/danbooru-fetch";
import { fakePorts } from "../../../../test/ports";
import { isBookmarked, shareOnPixiv } from "../../../pixiv-nhanced/on-pixiv";
import * as pixivSettings from "../../../pixiv-nhanced/settings";
import { shareOnX } from "../../../twitter-nhanced/on-x";
import { type Sight, writeSeen } from "../../../twitter-nhanced/seen";
import * as twitterSettings from "../../../twitter-nhanced/settings";
import { listen } from "../../messages";
import * as settings from "../../settings";
import { SITE } from "../../site";
import { start } from "../main";
import { BOOKMARK_DELAY } from "./share-button";

vi.mock("../../../twitter-nhanced/on-x", () => ({ shareOnX: vi.fn() }));
vi.mock("../../../pixiv-nhanced/on-pixiv", () => ({
  shareOnPixiv: vi.fn(),
  isBookmarked: vi.fn(),
}));

const FROM_DANBOORU = {
  id: fakeBrowser.runtime.id,
  tab: { id: 7, cookieStoreId: "firefox-default" },
};
const X_POST = "1870000000000000001";

let stop: AbortController;
let writeText: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>;

beforeEach(() => {
  stop = new AbortController();
  sessionStorage.clear();
  localStorage.clear();
  writeText = vi.fn(async () => undefined);
  vi.spyOn(navigator, "clipboard", "get").mockReturnValue({
    writeText,
  } as unknown as Clipboard);
  vi.mocked(shareOnX).mockImplementation(async (id, undo) => {
    // Twitter nHanced's page in the share's tab writes down what it did before it answers.
    await seeOnTwitter(id, { liked: !undo, retweeted: !undo });
    return undo
      ? { undone: { signedOut: false, like: "done", repost: "done" } }
      : {
          shared: {
            signedOut: false,
            like: "done",
            repost: "done",
            follow: "done",
            name: "made_up_artist",
          },
        };
  });
  // pixiv says the work is not bookmarked, until a test says otherwise.
  vi.mocked(isBookmarked).mockResolvedValue(false);
  vi.mocked(shareOnPixiv).mockImplementation(async (_, undo) =>
    undo
      ? { undone: { bookmark: "done" } }
      : { shared: { bookmark: "done", follow: "done", artist: "Made-up Painter" } },
  );
});

afterEach(() => {
  stop.abort();
  history.replaceState(null, "", "/");
});

/**
 * Danbooru's posts page with the tool started in it, the background script
 * listening to it, and the preview open at `id`. `source` gives the stand-in
 * post 2001 a source, and `pixiv` pixiv's id of it.
 */
async function openAt(
  id: number,
  { source, pixiv }: { source?: string; pixiv?: number } = {},
) {
  const page = id > 2000 ? 2 : 1;
  await settings.setSome({ hoverDelay: 0 });
  history.replaceState(null, "", `/posts?page=${page}&tags=red_scarf`);
  showDanbooru(postsPage({ tags: "red_scarf", page, csrfToken: "the page's token" }));
  const api = danbooruApi();
  const other = api.posts.get(2001);
  if (other && source !== undefined) other.source = source;
  if (other && pixiv !== undefined) other.pixiv_id = pixiv;
  const site = stubDanbooru({ api });
  listen();
  const sender = {
    ...FROM_DANBOORU,
    url: `${SITE}${location.pathname}${location.search}`,
  };
  fakePorts(sender);
  // The page's messages reach the background script's listener, from the page.
  vi.spyOn(promised.runtime, "sendMessage").mockImplementation(async (message) => {
    const answers = await fakeBrowser.runtime.onMessage.trigger(
      message,
      sender as object,
      () => undefined,
    );
    return answers.find((answer) => answer !== undefined);
  });
  const lightbox = await start({ navigate: () => undefined, signal: stop.signal });
  document
    .querySelector(`#post_${id} a.post-preview-link`)
    ?.dispatchEvent(
      new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }),
    );
  await vi.waitFor(() =>
    expect(document.querySelector(".dbx-lb-media")).toHaveAttribute(
      "data-post-id",
      String(id),
    ),
  );
  return { ...site, lightbox };
}

const button = (name: string) => screen.getByRole("button", { name });

/** What the button says of a share on Twitter and on pixiv, which follows unless turned off. */
const SHARE_ON_TWITTER =
  "Copy the link, like, retweet and follow the poster on Twitter (E)";
const SHARE_ON_PIXIV = "Copy the link, bookmark and follow the artist on pixiv (E)";

/** What Twitter nHanced writes down of a post it sees on Twitter, `ago` ms before now. */
const seeOnTwitter = (id: string, sight: Sight, ago = 0) =>
  writeSeen(new Map([[id, sight]]), Date.now() - ago);

/** The badge of the source's site, by what it says. */
const badge = () => screen.getByRole("img", { name: /^On / });
/** The same where there is to be none: null. */
const noBadge = () => screen.queryByRole("img", { name: /^On / });
/** The badge's heart, which says whether the work is bookmarked on pixiv. */
const heart = () => badge().querySelector(".dbx-lb-site-bookmarked");

/** Wait until the share's toast says `words`, among the page's live regions. */
const said = (words: string) =>
  vi.waitFor(() =>
    expect(
      screen.getAllByRole("status").map((status) => status.textContent),
    ).toContainEqual(expect.stringContaining(words)),
  );

describe("the preview's share button", () => {
  it("stands right after the source's copy button, with the badge of its site between them", async () => {
    await openAt(1002);

    const copy = button("Copy source link");
    expect(copy.nextElementSibling).toBe(badge());
    expect(badge().nextElementSibling).toBe(button(SHARE_ON_TWITTER));
  });

  it("copies a post on Twitter in the click, at Twitter nHanced's address, then likes and retweets it", async () => {
    await twitterSettings.setSome({ linkHost: "fixupx.com" });
    const { asked } = await openAt(1002);
    asked.length = 0;

    fireEvent.click(button(SHARE_ON_TWITTER));

    // In the click itself, before anything is awaited.
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      `https://fixupx.com/made_up_artist/status/${X_POST}`,
    );
    await said(
      "Copied the link, liked and retweeted on Twitter, and followed @made_up_artist.",
    );
    expect(shareOnX).toHaveBeenCalledExactlyOnceWith(X_POST, false, expect.anything());
    // The background script asked Danbooru for the source, without the browser's cookies.
    expect(asked).toEqual([
      expect.objectContaining({ method: "GET", credentials: "omit" }),
    ]);
    const shared = button("Take back the like and the retweet on Twitter (E)");
    expect(shared).toHaveAttribute("aria-pressed", "true");
    expect(shared).toHaveAttribute(
      "title",
      "Take back the like and the retweet on Twitter (E)",
    );
  });

  it("takes the share back on a second click, and copies nothing", async () => {
    await openAt(1002);
    fireEvent.click(button(SHARE_ON_TWITTER));
    await said("Copied the link, liked");
    writeText.mockClear();

    fireEvent.click(button("Take back the like and the retweet on Twitter (E)"));

    await vi.waitFor(() =>
      expect(button(SHARE_ON_TWITTER)).toHaveAttribute("aria-pressed", "false"),
    );
    expect(shareOnX).toHaveBeenLastCalledWith(X_POST, true, expect.anything());
    expect(writeText).not.toHaveBeenCalled();
  });

  it("does with E what a click does, once for a key held down", async () => {
    await openAt(1002);
    const press = (repeat = false) => fireEvent.keyDown(window, { key: "e", repeat });

    press();
    // In the key press itself, before anything is awaited.
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      `https://x.com/made_up_artist/status/${X_POST}`,
    );
    press(true);
    await said("Copied the link, liked and retweeted on Twitter");
    const shared = button("Take back the like and the retweet on Twitter (E)");
    await vi.waitFor(() => expect(shared).not.toHaveAttribute("aria-busy"));
    // Still down once the share is through: it is not taken back.
    press(true);
    expect(shared).not.toHaveAttribute("aria-busy");
    expect(shareOnX).toHaveBeenCalledOnce();

    press();
    await said("Took back the like and the retweet on Twitter.");
    expect(shareOnX).toHaveBeenLastCalledWith(X_POST, true, expect.anything());
    expect(writeText).toHaveBeenCalledOnce();
  });

  it("does nothing with E for a post without a source", async () => {
    await openAt(2001);

    fireEvent.keyDown(window, { key: "e" });

    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryAllByText(/Copied/)).toEqual([]);
  });

  it("says a follow where Twitter nHanced follows, as that changes", async () => {
    await twitterSettings.setSome({ follow: false });
    await openAt(1002);

    const share = button("Copy the link, like and retweet on Twitter (E)");
    expect(share).toHaveAttribute(
      "title",
      "Copy the link, like and retweet on Twitter (E)",
    );

    // Turned on, on the options page or in another tab, while the post is shown.
    await twitterSettings.setSome({ follow: true });

    await vi.waitFor(() => expect(share).toHaveAccessibleName(SHARE_ON_TWITTER));
    expect(share).toHaveAttribute("title", SHARE_ON_TWITTER);
  });

  it("says a follow where Pixiv nHanced follows, as that changes", async () => {
    await openAt(1001);
    const share = button(SHARE_ON_PIXIV);

    await pixivSettings.setSome({ follow: false });

    await vi.waitFor(() =>
      expect(share).toHaveAccessibleName("Copy the link and bookmark on pixiv (E)"),
    );
    expect(share).toHaveAttribute("title", "Copy the link and bookmark on pixiv (E)");
  });

  it("follows a change of Twitter nHanced's address made elsewhere", async () => {
    await openAt(1002);

    await twitterSettings.setSome({ linkHost: "fixvx.com" });
    fireEvent.click(button(SHARE_ON_TWITTER));

    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      `https://fixvx.com/made_up_artist/status/${X_POST}`,
    );
    // Until the share is through, which would go on in the next test.
    await said("Copied the link, liked and retweeted on Twitter");
  });

  it("copies a work on pixiv, then bookmarks it and follows its artist", async () => {
    await openAt(1001);

    fireEvent.click(button(SHARE_ON_PIXIV));

    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      "https://www.pixiv.net/artworks/9001",
    );
    await said("Copied the link, bookmarked on pixiv, and followed Made-up Painter.");
    expect(shareOnPixiv).toHaveBeenCalledExactlyOnceWith(
      "9001",
      false,
      expect.anything(),
    );
    expect(button("Take back the bookmark on pixiv (E)")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("copies the link of the image a post is, and bookmarks the work", async () => {
    await pixivSettings.setSome({ linkHost: "www.phixiv.net" });
    await openAt(2001, {
      source: "https://i.pximg.net/img-original/img/2024/01/01/00/00/00/9001_p3.png",
      pixiv: 9001,
    });

    fireEvent.click(button(SHARE_ON_PIXIV));

    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      "https://www.phixiv.net/artworks/9001/4",
    );
    await said(
      "Copied the link to image 4, bookmarked on pixiv, and followed Made-up Painter.",
    );
    expect(shareOnPixiv).toHaveBeenCalledExactlyOnceWith(
      "9001",
      false,
      expect.anything(),
    );
    // The source's own copy button copies the source, as before.
    fireEvent.click(button("Copy source link"));
    expect(writeText).toHaveBeenLastCalledWith("https://www.pixiv.net/artworks/9001");
  });

  it("copies a work on pixiv at Pixiv nHanced's address, as it changes", async () => {
    await pixivSettings.setSome({ linkHost: "www.phixiv.net" });
    await openAt(1001);

    fireEvent.click(button(SHARE_ON_PIXIV));
    expect(writeText).toHaveBeenLastCalledWith("https://www.phixiv.net/artworks/9001");
    await said("Copied the link, bookmarked on pixiv");
    fireEvent.click(button("Take back the bookmark on pixiv (E)"));
    await said("Took back the bookmark on pixiv.");

    await pixivSettings.setSome({ linkHost: "www.pixiv.net" });
    await vi.waitFor(async () =>
      expect(await pixivSettings.get("linkHost")).toBe("www.pixiv.net"),
    );
    fireEvent.click(button(SHARE_ON_PIXIV));
    expect(writeText).toHaveBeenLastCalledWith("https://www.pixiv.net/artworks/9001");
    // The share ends before the test does.
    await vi.waitFor(() =>
      expect(button("Take back the bookmark on pixiv (E)")).toHaveAttribute(
        "aria-pressed",
        "true",
      ),
    );
  });

  it("keeps each toast of two shares in a row, one above the other", async () => {
    await openAt(1002);
    let xDone: () => void = () => undefined;
    vi.mocked(shareOnX).mockImplementation(async () => {
      await new Promise<void>((resolve) => {
        xDone = resolve;
      });
      return { shared: { signedOut: true } };
    });
    fireEvent.click(button(SHARE_ON_TWITTER));
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    await vi.waitFor(() =>
      expect(document.querySelector(".dbx-lb-media")).toHaveAttribute(
        "data-post-id",
        "1001",
      ),
    );

    fireEvent.click(button(SHARE_ON_PIXIV));
    await said("Copied the link, bookmarked on pixiv");
    xDone();
    await said("Twitter is signed out");

    // One stack, the first share's toast above the second's, so that neither hides the other.
    const stacks = document.querySelectorAll(".dbx-toasts");
    expect(stacks).toHaveLength(1);
    expect([...(stacks[0]?.children ?? [])].map((toast) => toast.textContent)).toEqual([
      expect.stringContaining("Twitter is signed out"),
      expect.stringContaining("bookmarked on pixiv"),
    ]);
    // The one that fell short looks so, though the background script answered it.
    expect(
      [...(stacks[0]?.children ?? [])].map((toast) =>
        toast.classList.contains("dbx-toast-error"),
      ),
    ).toEqual([true, false]);
  });

  it("copies a source elsewhere, and asks nothing more", async () => {
    const { asked } = await openAt(2001, {
      source: "https://example.org/made-up-work",
    });
    asked.length = 0;

    fireEvent.click(button("Copy the link (E)"));

    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      "https://example.org/made-up-work",
    );
    await said("Copied the link.");
    expect(asked).toEqual([]);
    expect(button("Copy the link (E)")).toHaveAttribute("aria-pressed", "false");
  });

  it("is not there for a post without a source, as the copy button is not", async () => {
    await openAt(2001);

    expect(screen.queryByRole("button", { name: "Copy source link" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Copy the link/ })).toBeNull();
  });

  it("does nothing more where the link could not be copied", async () => {
    await openAt(1002);
    writeText.mockRejectedValue(new Error("Document is not focused."));

    fireEvent.click(button(SHARE_ON_TWITTER));

    await said("The link could not be copied, so nothing else was done.");
    expect(shareOnX).not.toHaveBeenCalled();
  });

  it("says what stood in the way, and is not pressed", async () => {
    await openAt(1002);
    vi.mocked(shareOnX).mockResolvedValue({ slow: true });

    fireEvent.click(button(SHARE_ON_TWITTER));

    await said(
      "Copied the link. Twitter did not show the post in time, so nothing was done there.",
    );
    expect(button(SHARE_ON_TWITTER)).toHaveAttribute("aria-pressed", "false");
  });
});

describe("the badge of the source's site, and the button's state", () => {
  const HOURS = 60 * 60 * 1000;

  it("says a post on Twitter was not seen liked or retweeted, and the button is not pressed", async () => {
    await openAt(1002);

    await vi.waitFor(() =>
      expect(badge()).toHaveAccessibleName(
        "On Twitter: not seen liked or retweeted in this browser",
      ),
    );
    // Marks alone: the link beside it names the site.
    expect(badge()).toHaveTextContent("");
    expect(badge()).toHaveAttribute(
      "title",
      "On Twitter: not seen liked or retweeted in this browser",
    );
    expect(button(SHARE_ON_TWITTER)).toHaveAttribute("aria-pressed", "false");
  });

  it("says a post seen liked and retweeted, and when, and the button is pressed: a click takes it back", async () => {
    await seeOnTwitter(X_POST, { liked: true, retweeted: true }, 2 * HOURS + 60_000);
    await openAt(1002);

    await vi.waitFor(() =>
      expect(badge()).toHaveAccessibleName(
        "On Twitter: seen liked and retweeted, 2 hours ago",
      ),
    );
    const pressed = button("Take back the like and the retweet on Twitter (E)");
    expect(pressed).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(pressed);

    await said("Took back the like and the retweet on Twitter.");
    expect(shareOnX).toHaveBeenCalledExactlyOnceWith(X_POST, true, expect.anything());
    expect(writeText).not.toHaveBeenCalled();
    expect(badge()).toHaveAccessibleName(
      "On Twitter: not seen liked or retweeted in this browser",
    );
    expect(button(SHARE_ON_TWITTER)).toHaveAttribute("aria-pressed", "false");
  });

  it("says a post seen liked alone, and the button is not pressed: a click shares it", async () => {
    await seeOnTwitter(X_POST, { liked: true, retweeted: false }, 5 * 60_000);
    await openAt(1002);

    await vi.waitFor(() =>
      expect(badge()).toHaveAccessibleName("On Twitter: seen liked, 5 minutes ago"),
    );
    fireEvent.click(button(SHARE_ON_TWITTER));

    await said("Copied the link, liked and retweeted on Twitter");
    expect(shareOnX).toHaveBeenCalledExactlyOnceWith(X_POST, false, expect.anything());
    expect(badge()).toHaveAccessibleName(
      "On Twitter: seen liked and retweeted, just now",
    );
    expect(button("Take back the like and the retweet on Twitter (E)")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("follows what a tab of Twitter writes down while the post is shown", async () => {
    await openAt(1002);
    await vi.waitFor(() =>
      expect(badge()).toHaveAccessibleName(
        "On Twitter: not seen liked or retweeted in this browser",
      ),
    );

    await seeOnTwitter(X_POST, { liked: true, retweeted: true });

    await vi.waitFor(() =>
      expect(
        button("Take back the like and the retweet on Twitter (E)"),
      ).toHaveAttribute("aria-pressed", "true"),
    );
    expect(badge()).toHaveAccessibleName(
      "On Twitter: seen liked and retweeted, just now",
    );

    await seeOnTwitter(X_POST, { liked: false, retweeted: true });

    await vi.waitFor(() =>
      expect(badge()).toHaveAccessibleName("On Twitter: seen retweeted, just now"),
    );
    expect(button(SHARE_ON_TWITTER)).toHaveAttribute("aria-pressed", "false");
  });

  it.each([
    ["X's own address", `https://x.com/made_up_artist/status/${X_POST}`],
    ["X's address without the poster", `https://x.com/i/status/${X_POST}`],
    ["Twitter's address", `https://twitter.com/made_up_artist/status/${X_POST}`],
    ["a picture of it", `https://twitter.com/made_up_artist/status/${X_POST}/photo/1`],
  ])("finds what was seen of a post by its id, at %s", async (_, source) => {
    await seeOnTwitter(X_POST, { liked: true, retweeted: true }, 3 * HOURS);
    await openAt(2001, { source });

    await vi.waitFor(() =>
      expect(badge()).toHaveAccessibleName(
        "On Twitter: seen liked and retweeted, 3 hours ago",
      ),
    );
    expect(button("Take back the like and the retweet on Twitter (E)")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows nothing of a source on pixiv until pixiv says whether the work is bookmarked", async () => {
    let answer: (bookmarked: boolean) => void = () => undefined;
    vi.mocked(isBookmarked).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await openAt(1001);

    expect(noBadge()).toBeNull();
    await vi.waitFor(() =>
      expect(isBookmarked).toHaveBeenCalledExactlyOnceWith("9001"),
    );

    answer(false);

    await vi.waitFor(() =>
      expect(badge()).toHaveAccessibleName("On pixiv: not bookmarked"),
    );
    expect(badge()).toHaveAttribute("title", "On pixiv: not bookmarked");
    expect(heart()).toBeVisible();
    expect(heart()).not.toHaveClass("dbx-lit");
    expect(button(SHARE_ON_PIXIV)).toHaveAttribute("aria-pressed", "false");
  });

  it("says a work pixiv says is bookmarked, and the button is pressed: a click takes it back", async () => {
    vi.mocked(isBookmarked).mockResolvedValue(true);
    await openAt(1001);

    await vi.waitFor(() =>
      expect(badge()).toHaveAccessibleName("On pixiv: bookmarked"),
    );
    expect(heart()).toHaveClass("dbx-lit");
    const pressed = button("Take back the bookmark on pixiv (E)");
    expect(pressed).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(pressed);

    await said("Took back the bookmark on pixiv.");
    expect(shareOnPixiv).toHaveBeenCalledExactlyOnceWith(
      "9001",
      true,
      expect.anything(),
    );
    expect(writeText).not.toHaveBeenCalled();
    expect(badge()).toHaveAccessibleName("On pixiv: not bookmarked");
    expect(button(SHARE_ON_PIXIV)).toHaveAttribute("aria-pressed", "false");
  });

  it("says what a share from here left, without asking pixiv again", async () => {
    await openAt(1001);
    await vi.waitFor(() =>
      expect(badge()).toHaveAccessibleName("On pixiv: not bookmarked"),
    );

    fireEvent.click(button(SHARE_ON_PIXIV));

    await said("Copied the link, bookmarked on pixiv");
    expect(badge()).toHaveAccessibleName("On pixiv: bookmarked");
    expect(isBookmarked).toHaveBeenCalledOnce();
  });

  it("asks pixiv again after a share that pixiv, signed out, did not take", async () => {
    vi.mocked(isBookmarked).mockResolvedValue(null);
    vi.mocked(shareOnPixiv).mockResolvedValue({ shared: { signedOut: true } });
    await openAt(1001);
    await vi.waitFor(() => expect(isBookmarked).toHaveBeenCalledOnce());

    fireEvent.click(button(SHARE_ON_PIXIV));
    await said("pixiv is signed out");
    await vi.waitFor(() => expect(isBookmarked).toHaveBeenCalledTimes(2));

    expect(noBadge()).toBeNull();
    expect(button(SHARE_ON_PIXIV)).toHaveAttribute("aria-pressed", "false");
  });

  it("asks pixiv again after an undo that pixiv did not confirm", async () => {
    vi.mocked(isBookmarked).mockResolvedValueOnce(true);
    vi.mocked(shareOnPixiv).mockResolvedValue({ undone: { bookmark: "slow" } });
    await openAt(1001);
    await vi.waitFor(() =>
      expect(badge()).toHaveAccessibleName("On pixiv: bookmarked"),
    );

    fireEvent.click(button("Take back the bookmark on pixiv (E)"));

    // It was taken back all the same, a moment later.
    await vi.waitFor(() =>
      expect(badge()).toHaveAccessibleName("On pixiv: not bookmarked"),
    );
    expect(isBookmarked).toHaveBeenCalledTimes(2);
    expect(button(SHARE_ON_PIXIV)).toHaveAttribute("aria-pressed", "false");
  });

  it("shows nothing where pixiv could not tell, and a click shares", async () => {
    vi.mocked(isBookmarked).mockResolvedValue(null);
    await openAt(1001);
    await vi.waitFor(() => expect(isBookmarked).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(noBadge()).toBeNull();
    expect(button(SHARE_ON_PIXIV)).toHaveAttribute("aria-pressed", "false");
  });

  it("asks pixiv nothing of a post gone past at once, and asks once of a post shown a moment", async () => {
    await openAt(1002);
    const go = (key: string, id: number) => {
      fireEvent.keyDown(window, { key });
      return vi.waitFor(() =>
        expect(document.querySelector(".dbx-lb-media")).toHaveAttribute(
          "data-post-id",
          String(id),
        ),
      );
    };

    await go("ArrowLeft", 1001);
    await go("ArrowRight", 1002);
    await new Promise((resolve) => setTimeout(resolve, BOOKMARK_DELAY + 100));
    expect(isBookmarked).not.toHaveBeenCalled();

    await go("ArrowLeft", 1001);
    await vi.waitFor(() =>
      expect(badge()).toHaveAccessibleName("On pixiv: not bookmarked"),
    );
    await go("ArrowRight", 1002);
    await go("ArrowLeft", 1001);
    await new Promise((resolve) => setTimeout(resolve, BOOKMARK_DELAY + 100));

    // What pixiv said is kept for the page's life.
    expect(isBookmarked).toHaveBeenCalledOnce();
    expect(badge()).toHaveAccessibleName("On pixiv: not bookmarked");
  });

  it("is not there for a source elsewhere", async () => {
    await openAt(2001, { source: "https://example.org/made-up-work" });

    expect(button("Copy the link (E)")).toBeVisible();
    expect(noBadge()).toBeNull();
  });
});
