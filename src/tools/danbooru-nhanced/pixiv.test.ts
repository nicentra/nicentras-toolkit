import { afterEach, describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { promised } from "../../test/browser";
import {
  PIXIV_SESSION,
  PIXIV_TOKEN,
  PIXIV_WORK,
  type PixivStandIn,
  pixivPage,
  pixivScript,
  standInPixiv,
} from "../../test/pixiv";
import { showPage } from "../../test/show-page";
import { type OnPixiv, onPixiv, type PixivAsk, shareOnPixiv } from "./pixiv";

const ASK: PixivAsk = {
  id: PIXIV_WORK.id,
  undo: false,
  follow: true,
  step: 1_000,
  look: 5,
};

let stopScript = () => undefined as unknown;
afterEach(() => stopScript());

/**
 * The work's page in the document, with pixiv's script, and the stand-in's
 * answers in place of `fetch`, with the session's cookie where the browser
 * is signed in, as the browser sends it.
 */
function onWorkPage(
  standIn: PixivStandIn,
  { signedIn = true, followed = false, token = PIXIV_TOKEN } = {},
) {
  showPage(
    pixivPage(PIXIV_WORK, { signedIn, followed }).replaceAll(PIXIV_TOKEN, token),
  );
  stopScript = pixivScript(document);
  vi.stubGlobal("fetch", async (input: URL | string, init: RequestInit = {}) => {
    const headers = Object.fromEntries(
      [...new Headers(init.headers)].map(([name, value]) => [
        name.toLowerCase(),
        value,
      ]),
    );
    if (signedIn) headers.cookie = `${PIXIV_SESSION.name}=${PIXIV_SESSION.value}`;
    const answer = standIn.answer({
      method: init.method ?? "GET",
      path: String(input),
      headers,
      body: typeof init.body === "string" ? init.body : "",
    });
    return new Response(answer.body, {
      status: answer.status,
      headers: { "Content-Type": answer.type },
    });
  });
}

describe("the script in a work's page", () => {
  it("bookmarks the work and follows its artist, as pixiv's own page does", async () => {
    const pixiv = standInPixiv();
    onWorkPage(pixiv);

    expect(await onPixiv(ASK)).toEqual({
      bookmark: "done",
      follow: "done",
      artist: "Made-up Painter",
    });
    expect(pixiv.done).toEqual([
      { action: "bookmark", id: PIXIV_WORK.id },
      { action: "follow", userId: PIXIV_WORK.userId },
    ]);
    expect(pixiv.refused).toEqual([]);
  });

  it("does nothing that is so already", async () => {
    const pixiv = standInPixiv({
      bookmarked: [PIXIV_WORK.id],
      following: [PIXIV_WORK.userId],
    });
    onWorkPage(pixiv, { followed: true });

    expect(await onPixiv(ASK)).toEqual({
      bookmark: "already",
      follow: "already",
      artist: "Made-up Painter",
    });
    expect(pixiv.done).toEqual([]);
  });

  it("follows nobody where the follow is turned off", async () => {
    const pixiv = standInPixiv();
    onWorkPage(pixiv);

    expect(await onPixiv({ ...ASK, follow: false })).toMatchObject({
      bookmark: "done",
      follow: "off",
    });
    expect(pixiv.done).toEqual([{ action: "bookmark", id: PIXIV_WORK.id }]);
  });

  it("takes the bookmark back, and leaves the follow", async () => {
    const pixiv = standInPixiv({
      bookmarked: [PIXIV_WORK.id],
      following: [PIXIV_WORK.userId],
    });
    onWorkPage(pixiv, { followed: true });

    expect(await onPixiv({ ...ASK, undo: true })).toEqual({
      bookmark: "done",
      follow: "off",
      artist: "Made-up Painter",
    });
    expect(pixiv.done).toEqual([{ action: "unbookmark", id: PIXIV_WORK.id }]);
    expect(pixiv.following).toContain(PIXIV_WORK.userId);
  });

  it("takes back no bookmark that is not there", async () => {
    const pixiv = standInPixiv();
    onWorkPage(pixiv);

    expect(await onPixiv({ ...ASK, undo: true })).toMatchObject({
      bookmark: "already",
    });
    expect(pixiv.done).toEqual([]);
  });

  it("says pixiv refused a bookmark sent without the page's token", async () => {
    const pixiv = standInPixiv();
    onWorkPage(pixiv, { token: "another made up token" });

    expect(await onPixiv({ ...ASK, follow: false })).toMatchObject({
      bookmark: "refused",
    });
    expect(pixiv.refused).toEqual(["/ajax/illusts/bookmarks/add"]);
  });

  it("does nothing where pixiv is signed out", async () => {
    const pixiv = standInPixiv();
    onWorkPage(pixiv, { signedIn: false });

    expect(await onPixiv(ASK)).toEqual({ signedOut: true });
    expect(pixiv.done).toEqual([]);
  });

  it("says pixiv has no such work", async () => {
    const pixiv = standInPixiv({ works: [] });
    onWorkPage(pixiv);

    expect(await onPixiv(ASK)).toEqual({ gone: true });
  });

  it("leaves a Follow button alone that says something else", async () => {
    const pixiv = standInPixiv();
    onWorkPage(pixiv);
    const button = document.querySelector('button[data-click-label="follow"]');
    if (button) button.textContent = "フォローする";

    expect(await onPixiv(ASK)).toMatchObject({ follow: "unclear" });
    expect(pixiv.following.size).toBe(0);
  });

  it("says the page could not be read where it has no data of pixiv's", async () => {
    onWorkPage(standInPixiv());
    document.getElementById("__NEXT_DATA__")?.remove();

    expect(await onPixiv(ASK)).toEqual({ unread: true });
  });
});

describe("the tab the work is opened in", () => {
  const TAB = 901;
  const TIMES = { load: 200, answer: 200, every: 5, step: 50, settle: 60 };

  /** The browser's tabs: the work's, which loads as `looks` say, and is closed. */
  function tabs(looks: Partial<Browser.tabs.Tab>[] = [{ status: "complete" }]) {
    const create = vi
      .spyOn(promised.tabs, "create")
      .mockResolvedValue({ id: TAB } as Browser.tabs.Tab);
    let looked = 0;
    vi.spyOn(promised.tabs, "get").mockImplementation(
      async () =>
        ({
          id: TAB,
          url: `https://www.pixiv.net/artworks/${PIXIV_WORK.id}`,
          ...looks[Math.min(looked++, looks.length - 1)],
        }) as Browser.tabs.Tab,
    );
    const remove = vi.spyOn(promised.tabs, "remove").mockResolvedValue(undefined);
    return { create, remove };
  }

  const script = (run: () => Promise<OnPixiv>) =>
    vi
      .spyOn(promised.scripting, "executeScript")
      .mockImplementation(
        async () =>
          [{ frameId: 0, result: await run() }] as unknown as Awaited<
            ReturnType<typeof promised.scripting.executeScript>
          >,
      );

  it("is opened in the background, outside containers, at the work, and closed", async () => {
    const { create, remove } = tabs();
    const ran = script(async () => ({ bookmark: "done", follow: "done", artist: "A" }));

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES),
    ).toEqual({ bookmark: "done", follow: "done", artist: "A" });
    expect(create).toHaveBeenCalledExactlyOnceWith({
      url: `https://www.pixiv.net/artworks/${PIXIV_WORK.id}`,
      active: false,
      cookieStoreId: "firefox-default",
    });
    expect(ran).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        target: { tabId: TAB },
        func: onPixiv,
        args: [
          expect.objectContaining({ id: PIXIV_WORK.id, undo: false, follow: true }),
        ],
      }),
    );
    expect(remove).toHaveBeenCalledExactlyOnceWith(TAB);
  });

  it("waits for the work's page, past the blank page a new tab is at first", async () => {
    const { remove } = tabs([
      { status: "complete", url: undefined },
      { status: "complete", url: "about:blank" },
      { status: "loading", url: undefined },
      { status: "complete" },
    ]);
    const ran = script(async () => ({ bookmark: "done", follow: "off", artist: "A" }));

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: false }, TIMES),
    ).toEqual({ bookmark: "done", follow: "off", artist: "A" });
    expect(ran).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledExactlyOnceWith(TAB);
  });

  it("is closed, and nothing is run, where it loaded a page whose address is not shown", async () => {
    const { remove } = tabs([
      { status: "complete", url: undefined },
      { status: "loading", url: undefined },
      { status: "complete", url: undefined },
    ]);
    const ran = script(async () => ({ signedOut: true }));

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES),
    ).toEqual({
      elsewhere: true,
    });
    expect(ran).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledExactlyOnceWith(TAB);
  });

  it("stays open a moment once the page's Follow button was clicked, and no longer otherwise", async () => {
    const { remove } = tabs();
    const answers: OnPixiv[] = [
      { bookmark: "done", follow: "done", artist: "A" },
      { bookmark: "done", follow: "already", artist: "A" },
    ];
    let answered = 0;
    script(async () => {
      answered = Date.now();
      return answers.shift() ?? { gone: true };
    });

    await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES);
    const followed = Date.now() - answered;
    await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES);
    const notFollowed = Date.now() - answered;

    expect(followed).toBeGreaterThanOrEqual(TIMES.settle - 5);
    expect(notFollowed).toBeLessThan(TIMES.settle - 5);
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it("is closed where the script fails", async () => {
    const { remove } = tabs();
    script(() => Promise.reject(new Error("No script runs in an error page.")));

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: true, follow: true }, TIMES),
    ).toEqual({
      unread: true,
    });
    expect(remove).toHaveBeenCalledExactlyOnceWith(TAB);
  });

  it("is closed where the page does not load in time, and nothing is run", async () => {
    const { remove } = tabs([{ status: "loading" }]);
    const ran = script(async () => ({ signedOut: true }));

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES),
    ).toEqual({
      slow: true,
    });
    expect(ran).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledExactlyOnceWith(TAB);
  });

  it("is closed where the script does not answer in time", async () => {
    const { remove } = tabs();
    script(() => new Promise(() => undefined));

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES),
    ).toEqual({
      slow: true,
    });
    expect(remove).toHaveBeenCalledExactlyOnceWith(TAB);
  });

  it("is closed, and nothing is run, where pixiv led to another site", async () => {
    const { remove } = tabs([
      { status: "complete", url: "https://accounts.pixiv.net/login" },
    ]);
    const ran = script(async () => ({ signedOut: true }));

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES),
    ).toEqual({
      elsewhere: true,
    });
    expect(ran).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledExactlyOnceWith(TAB);
  });
});
