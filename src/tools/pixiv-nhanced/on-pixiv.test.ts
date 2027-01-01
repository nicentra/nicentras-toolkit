import { beforeEach, describe, expect, it, vi } from "vitest";
import { type HiddenJob, inHiddenTab } from "@/background/hidden-tab";
import { promised } from "../../test/browser";
import {
  PIXIV_OTHER_WORK,
  PIXIV_SESSION,
  PIXIV_WORK,
  type PixivStandIn,
  standInPixiv,
} from "../../test/pixiv";
import type { ShareAnswer } from "./messages";
import {
  followOnPixiv,
  isBookmarked,
  isWorkPage,
  type OnPixiv,
  shareOnPixiv,
} from "./on-pixiv";

vi.mock("@/background/hidden-tab", () => ({ inHiddenTab: vi.fn() }));

const TAB = 77;
const ID = String(PIXIV_WORK.id);
const TIMES = { come: 100, answer: 100, every: 5, settle: 60 };
const SHARED: ShareAnswer = {
  shared: { bookmark: "done", follow: "done", artist: PIXIV_WORK.userName },
};

beforeEach(() => {
  // Firefox lets the extension into pixiv.
  vi.spyOn(promised.permissions, "contains").mockResolvedValue(true);
  // The hidden tab, at the work's page: the work runs in it at once.
  vi.mocked(inHiddenTab).mockImplementation(async (_, work) => ({
    value: await work(TAB),
  }));
});

/** How the share asked the hidden tab: its address, and its way in it. */
function asked(): { url: string; job: HiddenJob<OnPixiv> } {
  const [url = "", , job] = vi.mocked(inHiddenTab).mock.calls[0] ?? [];
  return { url, job: job as HiddenJob<OnPixiv> };
}

/** The page in the tab, which answers as `answers` say, one after the other. */
function page(...answers: (() => Promise<unknown>)[]) {
  let heard = 0;
  return vi
    .spyOn(promised.tabs, "sendMessage")
    .mockImplementation(() =>
      (answers[Math.min(heard++, answers.length - 1)] ?? notThere)(),
    );
}

/** No content script in the tab yet: Firefox refuses the message. */
const notThere = () =>
  Promise.reject(
    new Error("Could not establish connection. Receiving end does not exist."),
  );

describe("a work shared on pixiv for another tool", () => {
  it("is opened at its page in the hidden tab, whose page is asked to share it", async () => {
    const sendMessage = page(async () => SHARED);
    const turn = { waiting: vi.fn(), begins: vi.fn() };

    expect(await shareOnPixiv(ID, false, { times: TIMES, ...turn })).toEqual(SHARED);
    const { url, job } = asked();
    expect(url).toBe(`https://www.pixiv.net/artworks/${ID}`);
    expect(job).toMatchObject({ ...turn, come: TIMES.come });
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith(TAB, {
      tool: "pixiv-nhanced",
      ask: "share",
      id: ID,
    });
  });

  it("is followed alone for the tool's own preview, in the same tab", async () => {
    const followed: ShareAnswer = {
      shared: { bookmark: "off", follow: "done", artist: PIXIV_WORK.userName },
    };
    const sendMessage = page(async () => followed);

    expect(await followOnPixiv(ID, { times: TIMES })).toEqual(followed);
    expect(asked().url).toBe(`https://www.pixiv.net/artworks/${ID}`);
    expect(asked().job.settle?.(followed)).toBe(TIMES.settle);
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith(TAB, {
      tool: "pixiv-nhanced",
      ask: "follow",
      id: ID,
    });
  });

  it("takes the work's page, under a language too, and no other page", async () => {
    page(async () => SHARED);
    await shareOnPixiv(ID, false, { times: TIMES });
    const { arrived } = asked().job;

    expect(arrived(`https://www.pixiv.net/artworks/${ID}`)).toBe(true);
    expect(arrived(`https://www.pixiv.net/en/artworks/${ID}`)).toBe(true);
    expect(arrived(`https://www.pixiv.net/artworks/${PIXIV_OTHER_WORK.id}`)).toBe(
      false,
    );
    expect(arrived(`https://www.pixiv.net/artworks/${ID}0`)).toBe(false);
    expect(arrived(`https://pixiv.net/artworks/${ID}`)).toBe(false);
    expect(arrived(`https://www.pixiv.net.example/artworks/${ID}`)).toBe(false);
    expect(arrived(`http://www.pixiv.net/artworks/${ID}`)).toBe(false);
    expect(arrived("https://accounts.pixiv.net/login")).toBe(false);
    expect(isWorkPage("not an address", ID)).toBe(false);
  });

  it("is asked again until the page's script is there to answer", async () => {
    const undone: ShareAnswer = { undone: { bookmark: "done" } };
    const sendMessage = page(notThere, notThere, async () => undone);

    expect(await shareOnPixiv(ID, true, { times: TIMES })).toEqual(undone);
    expect(sendMessage).toHaveBeenCalledTimes(3);
    expect(sendMessage).toHaveBeenLastCalledWith(TAB, {
      tool: "pixiv-nhanced",
      ask: "undo",
      id: ID,
    });
  });

  it("is given up where the page's script never comes", async () => {
    page(notThere);

    expect(await shareOnPixiv(ID, false, { times: TIMES })).toEqual({ slow: true });
  });

  it("is given up where the page does not answer in time", async () => {
    page(() => new Promise(() => undefined));

    expect(await shareOnPixiv(ID, false, { times: TIMES })).toEqual({ slow: true });
  });

  it("is given up where the tab did not begin to load the work's page, and its page is not asked", async () => {
    vi.mocked(inHiddenTab).mockResolvedValue({ notThere: true });
    const sendMessage = page(async () => SHARED);

    expect(await shareOnPixiv(ID, false, { times: TIMES })).toEqual({ slow: true });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("opens no tab where Firefox does not let the extension into pixiv", async () => {
    const contains = vi
      .spyOn(promised.permissions, "contains")
      .mockResolvedValue(false);
    const sendMessage = page(async () => SHARED);

    expect(await shareOnPixiv(ID, false, { times: TIMES })).toEqual({ noLeave: true });
    expect(contains).toHaveBeenCalledWith({ origins: ["https://www.pixiv.net/*"] });
    expect(inHiddenTab).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("takes no answer of another form, and asks again", async () => {
    const sendMessage = page(
      async () => undefined,
      async () => ({ notShown: true }),
    );

    expect(await shareOnPixiv(ID, false, { times: TIMES })).toEqual({ notShown: true });
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["it did something", SHARED, TIMES.settle],
    [
      "it did nothing",
      {
        shared: { bookmark: "already", follow: "off", artist: PIXIV_WORK.userName },
      } satisfies ShareAnswer,
      0,
    ],
    ["pixiv was signed out", { shared: { signedOut: true } } satisfies ShareAnswer, 0],
    [
      "it only followed",
      {
        shared: { bookmark: "already", follow: "done", artist: PIXIV_WORK.userName },
      } satisfies ShareAnswer,
      TIMES.settle,
    ],
    [
      "it took a bookmark back",
      { undone: { bookmark: "done" } } satisfies ShareAnswer,
      TIMES.settle,
    ],
  ])(
    "keeps the tab on the page a moment where %s, so that pixiv's requests go through",
    async (_, answer, settle) => {
      page(async () => answer);
      await shareOnPixiv(ID, false, { times: TIMES });

      expect(asked().job.settle?.(answer)).toBe(settle);
    },
  );

  it("says the next job cannot count on a page that did not answer, which may still be loading", async () => {
    page(async () => SHARED);
    await shareOnPixiv(ID, false, { times: TIMES });
    const { keeps } = asked().job;

    expect(keeps?.({ slow: true })).toBe(false);
    expect(keeps?.(SHARED)).toBe(true);
    expect(keeps?.({ notShown: true })).toBe(true);
  });
});

describe("whether a work is bookmarked, asked from the background script", () => {
  /**
   * The stand-in pixiv in place of `fetch`, with the default store's
   * session where the browser is signed in and the request sends cookies.
   */
  function onPixiv(pixiv: PixivStandIn, { signedIn = true } = {}) {
    vi.spyOn(promised.permissions, "contains").mockResolvedValue(true);
    const fetched = vi.fn(async (input: URL | string, init: RequestInit = {}) => {
      const url = new URL(String(input));
      const headers: Record<string, string> = {};
      if (signedIn && init.credentials === "include")
        headers.cookie = `${PIXIV_SESSION.name}=${PIXIV_SESSION.value}`;
      const answer = pixiv.answer({
        method: init.method ?? "GET",
        path: url.pathname,
        headers,
        body: "",
      });
      return new Response(answer.body, {
        status: answer.status,
        headers: { "Content-Type": answer.type },
      });
    });
    vi.stubGlobal("fetch", fetched);
    return fetched;
  }

  it("is pixiv's answer, asked with Firefox's cookies of pixiv", async () => {
    const pixiv = standInPixiv({ bookmarked: [PIXIV_WORK.id] });
    const fetched = onPixiv(pixiv);

    expect(await isBookmarked(ID)).toBe(true);
    expect(await isBookmarked(String(PIXIV_OTHER_WORK.id))).toBe(false);
    expect(fetched).toHaveBeenCalledWith(
      `https://www.pixiv.net/ajax/illust/${ID}/bookmarkData`,
      expect.objectContaining({ credentials: "include", redirect: "error" }),
    );
    expect(pixiv.asked.every(({ signedIn }) => signedIn)).toBe(true);
  });

  it("cannot be told signed out, which pixiv answers with an error", async () => {
    onPixiv(standInPixiv({ bookmarked: [PIXIV_WORK.id] }), { signedIn: false });

    expect(await isBookmarked(ID)).toBeNull();
  });

  it("cannot be told of a work pixiv does not give", async () => {
    onPixiv(standInPixiv());

    expect(await isBookmarked("9999")).toBeNull();
  });

  it.each([
    ["an answer that is no JSON", () => new Response("<html>", { status: 200 })],
    ["an error of pixiv's", () => new Response("{}", { status: 500 })],
    [
      "a bookmark of another form",
      () =>
        Response.json({
          error: false,
          body: { bookmarkData: "yes", isBookmarkable: true },
        }),
    ],
    [
      "no answer",
      () => {
        throw new TypeError("NetworkError when attempting to fetch resource.");
      },
    ],
  ])("cannot be told from %s", async (_, answer) => {
    vi.spyOn(promised.permissions, "contains").mockResolvedValue(true);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer()),
    );

    expect(await isBookmarked(ID)).toBeNull();
  });

  it("asks nothing where Firefox does not let the extension into pixiv", async () => {
    const fetched = onPixiv(standInPixiv());
    const contains = vi
      .spyOn(promised.permissions, "contains")
      .mockResolvedValue(false);

    expect(await isBookmarked(ID)).toBeNull();
    expect(contains).toHaveBeenCalledWith({ origins: ["https://www.pixiv.net/*"] });
    expect(fetched).not.toHaveBeenCalled();
  });

  it("asks nothing of an id that is no work's", async () => {
    const fetched = onPixiv(standInPixiv());

    for (const id of ["", "0", "9001/../../ajax/user/1", "9001?x=1", " 9001"])
      expect(await isBookmarked(id)).toBeNull();
    expect(fetched).not.toHaveBeenCalled();
  });
});
