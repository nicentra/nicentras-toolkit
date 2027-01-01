import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { type HiddenJob, inHiddenTab } from "@/background/hidden-tab";
import { promised } from "../../test/browser";
import type { ShareAnswer } from "./messages";
import { isPostPage, type OnX, shareOnX } from "./on-x";

vi.mock("@/background/hidden-tab", () => ({ inHiddenTab: vi.fn() }));

const TAB = 77;
const ID = "1870000000000000001";
const TIMES = { come: 100, answer: 100, every: 5, within: 40, settle: 60 };
const SHARED: ShareAnswer = {
  shared: {
    signedOut: false,
    like: "done",
    repost: "done",
    follow: "done",
    name: "made_up_artist",
  },
};

beforeEach(() => {
  // The hidden tab, at the post's page: the work runs in it at once.
  vi.mocked(inHiddenTab).mockImplementation(async (_, work) => ({
    value: await work(TAB),
  }));
});

/** How the share asked the hidden tab: its address, and its way in it. */
function asked(): { url: string; job: HiddenJob<OnX> } {
  const [url = "", , job] = vi.mocked(inHiddenTab).mock.calls[0] ?? [];
  return { url, job: job as HiddenJob<OnX> };
}

/** The page in the tab, which answers as `answers` say from now on, one after the other. */
function page(...answers: (() => Promise<unknown>)[]) {
  let heard = 0;
  return vi
    .spyOn(promised.tabs, "sendMessage")
    .mockClear()
    .mockImplementation(() =>
      (answers[Math.min(heard++, answers.length - 1)] ?? notThere)(),
    );
}

/** No content script in the tab yet: Firefox refuses the message. */
const notThere = () =>
  Promise.reject(
    new Error("Could not establish connection. Receiving end does not exist."),
  );

describe("a post shared on Twitter for another tool", () => {
  it("is opened at Twitter's address of it in the hidden tab, whose page is asked to share it", async () => {
    const sendMessage = page(async () => SHARED);
    const turn = { waiting: vi.fn(), begins: vi.fn() };

    expect(await shareOnX(ID, false, { times: TIMES, ...turn })).toEqual(SHARED);
    const { url, job } = asked();
    expect(url).toBe(`https://x.com/i/status/${ID}`);
    expect(job).toMatchObject({ ...turn, come: TIMES.come });
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith(TAB, {
      tool: "twitter-nhanced",
      ask: "share",
      id: ID,
    });
  });

  it("takes the post's page where Twitter sends it on to the poster's address, and no other page", async () => {
    page(async () => SHARED);
    await shareOnX(ID, false, { times: TIMES });
    const { arrived } = asked().job;

    expect(arrived(`https://x.com/i/status/${ID}`)).toBe(true);
    expect(arrived(`https://x.com/made_up_artist/status/${ID}`)).toBe(true);
    expect(arrived(`https://x.com/i/web/status/${ID}`)).toBe(true);
    expect(arrived("https://x.com/made_up_artist/status/1870000000000000002")).toBe(
      false,
    );
    expect(arrived(`https://x.com/made_up_artist/status/${ID}/photo/1`)).toBe(false);
    expect(arrived(`https://twitter.com/made_up_artist/status/${ID}`)).toBe(false);
    expect(arrived(`https://x.com.example/made_up_artist/status/${ID}`)).toBe(false);
    expect(arrived("https://x.com/home")).toBe(false);
    expect(isPostPage("not an address", ID)).toBe(false);
  });

  it("is asked again until the page's script is there to answer", async () => {
    const undone: ShareAnswer = {
      undone: { signedOut: false, like: "done", repost: "done" },
    };
    const sendMessage = page(notThere, notThere, async () => undone);

    expect(await shareOnX(ID, true, { times: TIMES })).toEqual(undone);
    expect(sendMessage).toHaveBeenCalledTimes(3);
    expect(sendMessage).toHaveBeenLastCalledWith(TAB, {
      tool: "twitter-nhanced",
      ask: "undo",
      id: ID,
    });
  });

  it("is given up where the page's script never comes", async () => {
    page(notThere);

    expect(await shareOnX(ID, false, { times: TIMES })).toEqual({ slow: true });
  });

  it("is given up where the page does not answer in time", async () => {
    page(() => new Promise(() => undefined));

    expect(await shareOnX(ID, false, { times: TIMES })).toEqual({ slow: true });
  });

  it("is given up where the tab did not begin to load the post's page, and its page is not asked", async () => {
    vi.mocked(inHiddenTab).mockResolvedValue({ notThere: true });
    const sendMessage = page(async () => SHARED);

    expect(await shareOnX(ID, false, { times: TIMES })).toEqual({ slow: true });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("takes no answer of another form, and asks again", async () => {
    const sendMessage = page(
      async () => undefined,
      async () => ({ notShown: true }),
    );

    expect(await shareOnX(ID, false, { times: TIMES })).toEqual({ notShown: true });
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["it did something", SHARED],
    [
      "it took a like back",
      {
        undone: { signedOut: false, like: "done", repost: "already" },
      } satisfies ShareAnswer,
    ],
  ])(
    "leaves the page alone where %s, until Twitter has answered its requests",
    async (_, answer) => {
      page(async () => answer);
      await shareOnX(ID, false, { times: TIMES });
      let answers: () => void = () => undefined;
      const sendMessage = page(
        () =>
          new Promise((resolve) => {
            answers = () => resolve(true);
          }),
      );
      const over = vi.fn();

      const settling = asked().job.settle?.(answer, TAB)?.then(over);
      expect(sendMessage).toHaveBeenCalledExactlyOnceWith(TAB, {
        tool: "twitter-nhanced",
        ask: "settled",
        id: ID,
      });
      await new Promise((resolve) => setTimeout(resolve, TIMES.settle / 3));
      expect(over).not.toHaveBeenCalled();
      answers();
      await settling;
      expect(over).toHaveBeenCalledOnce();
    },
  );

  it("leaves the page alone for a bounded time where Twitter never answers", async () => {
    page(async () => SHARED);
    await shareOnX(ID, false, { times: TIMES });
    page(() => new Promise(() => undefined));
    const began = performance.now();

    await asked().job.settle?.(SHARED, TAB);

    expect(performance.now() - began).toBeGreaterThanOrEqual(TIMES.settle - 5);
  });

  it.each([
    [
      "it did nothing",
      {
        shared: {
          signedOut: false,
          like: "already",
          repost: "already",
          follow: "off",
          name: "made_up_artist",
        },
      } satisfies ShareAnswer,
    ],
    ["Twitter was signed out", { shared: { signedOut: true } } satisfies ShareAnswer],
    ["it showed no such post", { notShown: true } satisfies ShareAnswer],
  ])("has no request to wait for where %s", async (_, answer) => {
    page(async () => answer);
    await shareOnX(ID, false, { times: TIMES });

    expect(asked().job.settle?.(answer, TAB)).toBeUndefined();
  });

  it("goes on to the post within the page that is there, where the page says that it shows it", async () => {
    page(async () => SHARED);
    await shareOnX(ID, false, { times: TIMES });
    const { within } = asked().job;
    const sendMessage = page(
      async () => true,
      async () => false,
      async () => "true",
      notThere,
      () => new Promise(() => undefined),
    );

    expect(await within?.(TAB)).toBe(true);
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith(TAB, {
      tool: "twitter-nhanced",
      ask: "go",
      id: ID,
    });
    // It does not show it, says something else, has no script of the
    // extension (another site's page), or does not answer in time.
    for (let time = 0; time < 4; time++) expect(await within?.(TAB)).toBe(false);
  });

  it("says each step as the page in its tab begins it, and hears no other tab, page or extension", async () => {
    const begins = (step: string, more: object = {}) => ({
      message: { tool: "twitter-nhanced", begins: step, ...more },
      sender: {
        id: fakeBrowser.runtime.id,
        url: `https://x.com/made_up_artist/status/${ID}`,
        tab: { id: TAB },
      },
    });
    const like = begins("like");
    const says = async ({ message, sender }: typeof like) => {
      const heard: unknown[] = await fakeBrowser.runtime.onMessage.trigger(
        message,
        sender as Browser.runtime.MessageSender,
        () => undefined,
      );
      return heard;
    };
    page(async () => {
      await says(like);
      await says({ ...like, sender: { ...like.sender, tab: { id: TAB + 1 } } });
      await says({ ...like, sender: { ...like.sender, id: "another@extension" } });
      await says({
        ...like,
        sender: { ...like.sender, url: "https://x.com.example/" },
      });
      await says(begins("bookmark"));
      await says(begins("like", { words: "anything" }));
      await says(begins("repost"));
      return SHARED;
    });
    const step = vi.fn();

    await shareOnX(ID, false, { times: TIMES, step });
    expect(step.mock.calls).toEqual([["like"], ["repost"]]);

    // The share is through: nothing more is heard.
    await says(like);
    expect(step).toHaveBeenCalledTimes(2);
  });

  it("says the next job cannot count on a page that did not answer, which may still be loading", async () => {
    page(async () => SHARED);
    await shareOnX(ID, false, { times: TIMES });
    const { keeps } = asked().job;

    expect(keeps?.({ slow: true })).toBe(false);
    expect(keeps?.(SHARED)).toBe(true);
    expect(keeps?.({ notShown: true })).toBe(true);
  });
});
