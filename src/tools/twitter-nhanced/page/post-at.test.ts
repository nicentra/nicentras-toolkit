import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { fakeMenus } from "../../../test/menus";
import { showPage } from "../../../test/show-page";
import { X_PICTURE, X_PICTURED, xListPage, xPicturePage } from "../../../test/x";
import { listenForSearch } from "./post-at";

const FROM_BACKGROUND = {
  id: fakeBrowser.runtime.id,
  url: `${browser.runtime.getURL("/")}_generated_background_page.html`,
};
const ASK = { tool: "twitter-nhanced", ask: "postAt", target: 41 };
const TOAST = "Could not tell which post this picture is from.";

let stop: () => void;
beforeEach(() => {
  stop = listenForSearch();
});
afterEach(() => stop());

/** What the page answers where the menu was opened on the element of `selector`; undefined where it takes no message. */
async function postAt(selector: string, message: unknown = ASK, sender = {}) {
  const element = document.querySelector(selector);
  if (!element) throw new Error(`Nothing is ${selector}.`);
  vi.spyOn(fakeMenus, "getTargetElement").mockImplementation((target) =>
    target === ASK.target ? element : null,
  );
  const answers = await fakeBrowser.runtime.onMessage.trigger(
    message,
    { ...FROM_BACKGROUND, ...sender },
    () => undefined,
  );
  return answers.find((answer) => answer !== undefined);
}

const pictureOf = ({ id }: { id: string }) => `img[src*="/media/${id}"]`;
const toast = () => document.querySelector(".tnx-toast.tnx-show")?.textContent ?? null;

describe("the post a picture belongs to", () => {
  beforeEach(() => {
    vi.spyOn(document, "URL", "get").mockReturnValue("https://x.com/home");
    showPage(xListPage(Object.values(X_PICTURED)));
  });

  it("is the post it stands in, where it is in no link", async () => {
    expect(await postAt(pictureOf(X_PICTURED.alone))).toBe(X_PICTURED.alone.id);
    expect(toast()).toBeNull();
  });

  it("is the post that was retweeted", async () => {
    expect(await postAt(pictureOf(X_PICTURED.retweeted))).toBe(X_PICTURED.retweeted.id);
  });

  it("is the quoted post, where a link in it names it", async () => {
    const { quotes } = X_PICTURED.quoting;
    expect(await postAt(pictureOf(quotes))).toBe(quotes.id);
  });

  it("is not told, and said so, where nothing in the quoted post names it", async () => {
    expect(await postAt(pictureOf(X_PICTURED.quotingAlone.quotes))).toBeNull();
    expect(toast()).toBe(TOAST);
  });

  it("is not told where the links in the quoted post name two", async () => {
    const picture = pictureOf(X_PICTURED.quoting.quotes);
    const other = document.createElement("a");
    other.href = "https://x.com/someone/status/9";
    document.querySelector(picture)?.closest('div[role="link"]')?.append(other);

    expect(await postAt(picture)).toBeNull();
  });
});

describe("the post of the picture view", () => {
  const { post, replies } = X_PICTURE;
  const at = (path: string) =>
    vi.spyOn(document, "URL", "get").mockReturnValue(`https://x.com${path}`);
  beforeEach(() => showPage(xPicturePage(post, replies)));

  it("is the one the address names, as the address is now", async () => {
    at(`/${post.user}/status/${post.id}/photo/1`);
    expect(await postAt(pictureOf(post))).toBe(post.id);

    // The view went on to another post, without a load.
    at("/another_artist/status/99/photo/2");
    expect(await postAt(pictureOf(post))).toBe("99");
  });

  it("is the reply's for a picture in a reply beside it", async () => {
    at(`/${post.user}/status/${post.id}/photo/1`);
    expect(await postAt(pictureOf(replies[0]))).toBe(replies[0].id);
  });

  it("is not told for a picture in no post where the address shows none", async () => {
    at(`/${post.user}/status/${post.id}`);
    expect(await postAt(pictureOf(post))).toBeNull();
    expect(toast()).toBe(TOAST);
  });
});

it("says so where the element is gone", async () => {
  showPage(xListPage([X_PICTURED.own]));
  expect(await postAt("img", { ...ASK, target: 40 })).toBeNull();
  expect(toast()).toBe(TOAST);
});

describe("what the page refuses", () => {
  beforeEach(() => showPage(xListPage([X_PICTURED.alone])));

  it.each([
    ["another tool's message", { ...ASK, tool: "pixiv-nhanced" }],
    ["a kind it does not know", { ...ASK, ask: "postOf" }],
    ["a field too many", { ...ASK, id: "7" }],
    ["a target that is no number", { ...ASK, target: "41" }],
    ["no target", { tool: ASK.tool, ask: ASK.ask }],
    ["a list", [ASK]],
    ["nothing", null],
  ])("is %s", async (_, message) => {
    expect(await postAt("img", message)).toBeUndefined();
    expect(toast()).toBeNull();
  });

  it.each([
    ["a content script", { tab: { id: 1 } }],
    ["another extension", { id: "someone-else@example.org" }],
    ["a page of Twitter's", { url: "https://x.com/home" }],
  ])("is a message from %s", async (_, sender) => {
    expect(await postAt("img", ASK, sender)).toBeUndefined();
  });
});
