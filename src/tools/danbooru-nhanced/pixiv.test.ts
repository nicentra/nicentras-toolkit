import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { type HiddenJob, inHiddenTab } from "@/background/hidden-tab";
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
import {
  isWorkPage,
  type OnPixiv,
  onPixiv,
  type PixivAsk,
  type PixivEnd,
  shareOnPixiv,
} from "./pixiv";

vi.mock("@/background/hidden-tab", () => ({ inHiddenTab: vi.fn() }));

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

describe("the work's page in the hidden tab", () => {
  const TAB = 901;
  const TIMES = { load: 200, answer: 200, every: 5, step: 50, settle: 60 };
  const WORK_PAGE = `https://www.pixiv.net/artworks/${PIXIV_WORK.id}`;

  beforeEach(() => {
    // The hidden tab, at the work's page: the work runs in it at once.
    vi.mocked(inHiddenTab).mockImplementation(async (_, work) => ({
      value: await work(TAB),
    }));
  });

  /** How the share asked the hidden tab: its address, and its way in it. */
  function asked(): { url: string; job: HiddenJob<PixivEnd> } {
    const [url = "", , job] = vi.mocked(inHiddenTab).mock.calls[0] ?? [];
    return { url, job: job as HiddenJob<PixivEnd> };
  }

  /** The tab as Firefox shows it, look by look as the page loads. */
  function loads(looks: Partial<Browser.tabs.Tab>[] = [{ status: "complete" }]) {
    let looked = 0;
    return vi.spyOn(promised.tabs, "get").mockImplementation(
      async () =>
        ({
          id: TAB,
          url: WORK_PAGE,
          ...looks[Math.min(looked++, looks.length - 1)],
        }) as Browser.tabs.Tab,
    );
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

  it("is opened at the work, and the script is run there once it has loaded", async () => {
    loads([{ status: "loading" }, { status: "loading" }, { status: "complete" }]);
    const ran = script(async () => ({ bookmark: "done", follow: "done", artist: "A" }));
    const turn = { waiting: vi.fn(), begins: vi.fn() };

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES, turn),
    ).toEqual({ bookmark: "done", follow: "done", artist: "A" });
    const { url, job } = asked();
    expect(url).toBe(WORK_PAGE);
    expect(job).toMatchObject({ ...turn, come: TIMES.load });
    expect(ran).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        target: { tabId: TAB },
        func: onPixiv,
        args: [
          expect.objectContaining({ id: PIXIV_WORK.id, undo: false, follow: true }),
        ],
      }),
    );
  });

  it("takes the work's page, in pixiv's English too, and no other page", async () => {
    loads();
    script(async () => ({ bookmark: "done", follow: "off", artist: "A" }));
    await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: false }, TIMES);
    const { arrived } = asked().job;

    expect(arrived(WORK_PAGE)).toBe(true);
    expect(arrived(`https://www.pixiv.net/en/artworks/${PIXIV_WORK.id}`)).toBe(true);
    expect(arrived("https://www.pixiv.net/artworks/9002")).toBe(false);
    expect(arrived(`https://www.pixiv.net/artworks/${PIXIV_WORK.id}0`)).toBe(false);
    expect(arrived("https://accounts.pixiv.net/login")).toBe(false);
    expect(arrived(`https://pixiv.net.example/artworks/${PIXIV_WORK.id}`)).toBe(false);
    expect(isWorkPage("not an address", PIXIV_WORK.id)).toBe(false);
  });

  it("stays on the page a moment once the page's Follow button was clicked, and no longer otherwise", async () => {
    loads();
    script(async () => ({ bookmark: "done", follow: "done", artist: "A" }));
    await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES);
    const { settle } = asked().job;

    expect(settle?.({ bookmark: "done", follow: "done", artist: "A" })).toBe(
      TIMES.settle,
    );
    expect(settle?.({ bookmark: "done", follow: "already", artist: "A" })).toBe(0);
    expect(settle?.({ bookmark: "done", follow: "off", artist: "A" })).toBe(0);
    expect(settle?.({ slow: true })).toBe(0);
  });

  it("says the next job cannot count on a page that did not load, or whose script did not answer", async () => {
    loads();
    script(async () => ({ bookmark: "done", follow: "done", artist: "A" }));
    await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES);
    const { keeps } = asked().job;

    expect(keeps?.({ slow: true })).toBe(false);
    expect(keeps?.({ unread: true })).toBe(true);
    expect(keeps?.({ elsewhere: true })).toBe(true);
    expect(keeps?.({ bookmark: "done", follow: "done", artist: "A" })).toBe(true);
  });

  it("is given up, and nothing is run, where the tab did not begin to load the work's page", async () => {
    vi.mocked(inHiddenTab).mockResolvedValue({ notThere: true });
    const ran = script(async () => ({ signedOut: true }));

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES),
    ).toEqual({ slow: true });
    expect(ran).not.toHaveBeenCalled();
  });

  it("runs nothing where the page loaded at an address it is not shown", async () => {
    loads([
      { status: "loading", url: undefined },
      { status: "complete", url: undefined },
    ]);
    const ran = script(async () => ({ signedOut: true }));

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES),
    ).toEqual({ elsewhere: true });
    expect(ran).not.toHaveBeenCalled();
  });

  it("runs nothing where pixiv led to another site", async () => {
    loads([{ status: "complete", url: "https://accounts.pixiv.net/login" }]);
    const ran = script(async () => ({ signedOut: true }));

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES),
    ).toEqual({ elsewhere: true });
    expect(ran).not.toHaveBeenCalled();
  });

  it("runs nothing where the page does not load in time", async () => {
    loads([{ status: "loading" }]);
    const ran = script(async () => ({ signedOut: true }));

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES),
    ).toEqual({ slow: true });
    expect(ran).not.toHaveBeenCalled();
  });

  it("runs nothing where the owner closed the tab", async () => {
    vi.spyOn(promised.tabs, "get").mockRejectedValue(
      new Error(`Invalid tab ID: ${TAB}`),
    );
    const ran = script(async () => ({ signedOut: true }));

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES),
    ).toEqual({ slow: true });
    expect(ran).not.toHaveBeenCalled();
  });

  it("says the page could not be read where the script fails", async () => {
    loads();
    script(() => Promise.reject(new Error("No script runs in an error page.")));

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: true, follow: true }, TIMES),
    ).toEqual({ unread: true });
  });

  it("is given up where the script does not answer in time", async () => {
    loads();
    script(() => new Promise(() => undefined));

    expect(
      await shareOnPixiv(PIXIV_WORK.id, { undo: false, follow: true }, TIMES),
    ).toEqual({ slow: true });
  });
});
