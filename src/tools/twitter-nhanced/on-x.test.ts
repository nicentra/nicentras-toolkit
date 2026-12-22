import { describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { promised } from "../../test/browser";
import type { ShareAnswer } from "./messages";
import { shareOnX } from "./on-x";

const TAB = 77;
const ID = "1870000000000000001";
const TIMES = { come: 100, answer: 100, every: 5, settle: 60 };
const SHARED: ShareAnswer = {
  shared: {
    signedOut: false,
    like: "done",
    repost: "done",
    follow: "done",
    name: "made_up_artist",
  },
};

/** The post's tab, which the page in it answers as `answers` say, one after the other. */
function tab(...answers: (() => Promise<unknown>)[]) {
  const create = vi
    .spyOn(promised.tabs, "create")
    .mockResolvedValue({ id: TAB } as Browser.tabs.Tab);
  let asked = 0;
  const sendMessage = vi
    .spyOn(promised.tabs, "sendMessage")
    .mockImplementation(() =>
      (answers[Math.min(asked++, answers.length - 1)] ?? notThere)(),
    );
  const remove = vi.spyOn(promised.tabs, "remove").mockResolvedValue(undefined);
  return { create, sendMessage, remove };
}

/** No content script in the tab yet: Firefox refuses the message. */
const notThere = () =>
  Promise.reject(
    new Error("Could not establish connection. Receiving end does not exist."),
  );

describe("a post shared on X for another tool", () => {
  it("is opened at X's address of it, in the background, outside containers, and closed", async () => {
    const { create, sendMessage, remove } = tab(async () => SHARED);

    expect(await shareOnX(ID, false, TIMES)).toEqual(SHARED);
    expect(create).toHaveBeenCalledExactlyOnceWith({
      url: `https://x.com/i/status/${ID}`,
      active: false,
      cookieStoreId: "firefox-default",
    });
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith(TAB, {
      tool: "twitter-nhanced",
      ask: "share",
      id: ID,
    });
    expect(remove).toHaveBeenCalledExactlyOnceWith(TAB);
  });

  it("is asked again until the page's script is there to answer", async () => {
    const undone: ShareAnswer = {
      undone: { signedOut: false, like: "done", repost: "done" },
    };
    const { sendMessage, remove } = tab(notThere, notThere, async () => undone);

    expect(await shareOnX(ID, true, TIMES)).toEqual(undone);
    expect(sendMessage).toHaveBeenCalledTimes(3);
    expect(sendMessage).toHaveBeenLastCalledWith(TAB, {
      tool: "twitter-nhanced",
      ask: "undo",
      id: ID,
    });
    expect(remove).toHaveBeenCalledExactlyOnceWith(TAB);
  });

  it("is given up, and its tab closed, where the page never comes", async () => {
    const { remove } = tab(notThere);

    expect(await shareOnX(ID, false, TIMES)).toEqual({ slow: true });
    expect(remove).toHaveBeenCalledExactlyOnceWith(TAB);
  });

  it("is given up, and its tab closed, where the page does not answer in time", async () => {
    const { remove } = tab(() => new Promise(() => undefined));

    expect(await shareOnX(ID, false, TIMES)).toEqual({ slow: true });
    expect(remove).toHaveBeenCalledExactlyOnceWith(TAB);
  });

  it("takes no answer of another form, and asks again", async () => {
    const { sendMessage } = tab(
      async () => undefined,
      async () => ({ notShown: true }),
    );

    expect(await shareOnX(ID, false, TIMES)).toEqual({ notShown: true });
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["it did something", SHARED, true],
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
      false,
    ],
    ["X was signed out", { shared: { signedOut: true } } satisfies ShareAnswer, false],
  ])(
    "keeps the tab open a moment where %s, so that X's requests go through",
    async (_, answer, waits) => {
      let answered = 0;
      const { remove } = tab(async () => {
        answered = Date.now();
        return answer;
      });
      let closed = 0;
      remove.mockImplementation(async () => {
        closed = Date.now();
      });

      await shareOnX(ID, false, TIMES);

      if (waits) expect(closed - answered).toBeGreaterThanOrEqual(TIMES.settle - 5);
      else expect(closed - answered).toBeLessThan(TIMES.settle - 5);
    },
  );

  it("is no error where the owner closed its tab first", async () => {
    const { remove } = tab(async () => SHARED);
    remove.mockRejectedValue(new Error("Invalid tab ID: 77"));

    expect(await shareOnX(ID, false, TIMES)).toEqual(SHARED);
  });
});
