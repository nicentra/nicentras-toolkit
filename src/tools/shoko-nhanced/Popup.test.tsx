import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Browser, browser } from "wxt/browser";
import { promised } from "../../test/browser";
import type { How, Shown } from "./messages";
import { PATIENCE, ShokoNhancedPopup } from "./Popup";

const AT = {
  site: "hstream.moe",
  needs: null,
  failed: null,
  asOf: Date.UTC(2027, 0, 1, 9, 5),
  isPrivate: false,
} as const;

const there = (
  numbers: number[] | null,
  here: boolean | null,
  more: Partial<Shown> = {},
): Shown => ({
  ...AT,
  ...more,
  told: {
    is: "there",
    name: "猫と電池",
    address: "http://shoko.example:8111/webui/collection/series/11",
    count: { here: 2, out: 3, more: false, numbers, episode: { number: 3, here } },
    said: false,
  },
});

const MAYBE: Shown = {
  ...AT,
  told: {
    is: "maybe",
    candidates: [
      { anidb: 90_003, name: "雪だるま工場", year: 2021, episodes: 2 },
      { anidb: 90_004, name: "魚電車", year: null, episodes: 1 },
    ],
  },
};
const not = (told: Partial<Extract<Shown["told"], { is: "not" }>> = {}): Shown => ({
  ...AT,
  told: { is: "not", regular: false, said: false, ...told },
});

type Asked = { ask: string; tab: number; how?: How; is?: number | null };

/** What the popup asked of the background script, in order. */
let asked: Asked[];
let tab: number;
/** The tabs the browser says there are. */
let shownTabs: Browser.tabs.Tab[];

/** The background script, which answers each kind or `how` as `answers` has it. */
function background(answers: Record<string, Shown | null | Promise<Shown | null>>) {
  vi.spyOn(promised.runtime, "sendMessage").mockImplementation(async (message) => {
    const { tool: _tool, ...one } = message as Asked & { tool: string };
    asked.push(one);
    return answers[one.how ?? one.ask];
  });
}

/** The popup over a tab at `url`; what hears that it is known whether the block is there. */
async function openOver(url = "https://hstream.moe/hentai/neko-to-denchi-3") {
  const onKnown = vi.fn();
  const { id = 0 } = await browser.tabs.create({ url, active: true });
  tab = id;
  shownTabs = [await browser.tabs.get(id)];
  vi.spyOn(promised.tabs, "query").mockImplementation(async () => shownTabs);
  render(<ShokoNhancedPopup onKnown={onKnown} />);
  return onKnown;
}

const block = () => screen.findByRole("region", { name: "Shoko nHanced" });

beforeEach(() => {
  asked = [];
});

describe("the popup's block", () => {
  it("is not there over any other tab, which nothing is asked for", async () => {
    background({});
    const onKnown = await openOver("https://example.org/");
    await waitFor(() => expect(onKnown).toHaveBeenCalled());
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(asked).toEqual([]);
  });

  it("says what is known at once, and the episodes as they come, line for line", async () => {
    const due = Promise.withResolvers<Shown>();
    background({ kept: there(null, null), due: due.promise });
    const onKnown = await openOver();

    const shoko = within(await block());
    expect(onKnown).toHaveBeenCalled();
    const lines = ["Looking for episode 3…", "You have 2 of 3 episodes."];
    for (const line of lines) expect(shoko.getByText(line)).toBeVisible();
    expect(shoko.getByRole("button", { name: "Look again" })).toBeDisabled();

    due.resolve(there([1, 2], false));
    expect(await shoko.findByText("You have episodes 1 and 2 of 3.")).toBeVisible();
    expect(shoko.getByText("Episode 3 is not there.")).toBeVisible();
    expect(shoko.getByText("As of Jan 1, 2027", { exact: false })).toBeVisible();
  });

  it("opens the series in Shoko, in a new tab", async () => {
    background({ kept: there([1, 2], false), due: there([1, 2], false) });
    await openOver();
    const close = vi.spyOn(window, "close").mockImplementation(() => undefined);
    const create = vi.spyOn(promised.tabs, "create");

    const link = await screen.findByRole("link", { name: "猫と電池" });
    expect(link).toHaveAttribute(
      "href",
      "http://shoko.example:8111/webui/collection/series/11",
    );
    fireEvent.click(link);

    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith({
      url: "http://shoko.example:8111/webui/collection/series/11",
    });
  });

  it("asks which one it is, and takes the answer, whose episodes come after it", async () => {
    const answers: Record<string, Shown> = {
      kept: MAYBE,
      due: MAYBE,
      answer: there(null, null),
    };
    background(answers);
    await openOver();
    expect(await screen.findByText("Maybe this one?")).toBeVisible();
    const list = within(screen.getByRole("list", { name: "Series it may be" }));
    expect(list.getByText("2021, 2 episodes")).toBeVisible();
    expect(list.getByText("1 episode")).toBeVisible();

    const yes = list.getByRole("button", { name: "Yes, this one: 魚電車" });
    await waitFor(() => expect(yes).toBeEnabled());
    answers.due = there([1, 3], true);
    fireEvent.click(yes);

    expect(await screen.findByText("Episode 3 is there.")).toBeVisible();
    expect(asked.slice(-2)).toEqual([
      { ask: "answer", tab, is: 90_004 },
      { ask: "tab", tab, how: "due" },
    ]);
  });

  it("takes 'None of these', and takes it back", async () => {
    const answers: Record<string, Shown> = {
      kept: MAYBE,
      due: MAYBE,
      answer: not({ said: true }),
      takeBack: MAYBE,
    };
    background(answers);
    await openOver();
    const none = await screen.findByRole("button", { name: "None of these" });
    await waitFor(() => expect(none).toBeEnabled());
    answers.due = not({ said: true });
    fireEvent.click(none);

    expect(await screen.findByText("Not in your Shoko.")).toBeVisible();
    expect(asked).toContainEqual({ ask: "answer", tab, is: null });

    answers.due = MAYBE;
    fireEvent.click(screen.getByRole("button", { name: "Take it back" }));
    expect(await screen.findByText("Maybe this one?")).toBeVisible();
  });

  it("looks again now", async () => {
    background({ kept: not(), due: not(), now: there([1, 2, 3], true) });
    await openOver();
    expect(await screen.findByText("Not in your Shoko.")).toBeVisible();
    const again = screen.getByRole("button", { name: "Look again" });
    await waitFor(() => expect(again).toBeEnabled());
    fireEvent.click(again);
    expect(await screen.findByText("Episode 3 is there.")).toBeVisible();
    expect(asked.map(({ how }) => how)).toEqual(["kept", "due", "now"]);
  });

  it("is not there over a regular anime that Shoko does not have", async () => {
    background({ kept: not({ regular: true }), due: not({ regular: true }) });
    const onKnown = await openOver("https://myanimelist.net/anime/1");
    await waitFor(() => expect(asked).toHaveLength(2));
    expect(onKnown).toHaveBeenCalled();
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });

  it("waits for AniList to say that, for a moment", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const due = Promise.withResolvers<Shown>();
    const unknown = { is: "unknown", why: "asking", regular: false } as const;
    background({ kept: { ...AT, told: unknown }, due: due.promise });
    const onKnown = await openOver("https://anilist.co/anime/700002");
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    expect(onKnown).not.toHaveBeenCalled();
    vi.advanceTimersByTime(PATIENCE);
    expect(onKnown).toHaveBeenCalled();
    vi.useRealTimers();
    expect(await screen.findByText("Looking it up…")).toBeVisible();
    due.resolve(not({ regular: true }));
    await waitFor(() => expect(screen.queryByRole("region")).not.toBeInTheDocument());
  });

  it("has one line, with a way to the options page, where there is no address", async () => {
    background({
      kept: { ...not(), needs: "address", asOf: null },
      due: { ...not(), needs: "address", asOf: null },
    });
    await openOver();
    expect(
      await screen.findByText("Give Shoko's address to look this up."),
    ).toBeVisible();
    expect(screen.queryByText("Not in your Shoko.")).not.toBeInTheDocument();
    vi.spyOn(window, "close").mockImplementation(() => undefined);
    const create = vi.spyOn(promised.tabs, "create");
    shownTabs = [];
    fireEvent.click(screen.getByRole("button", { name: "Options" }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        url: `${browser.runtime.getURL("/options.html")}#shoko-nhanced`,
        active: true,
      }),
    );
  });

  it("says that Shoko does not answer, with what was known before", async () => {
    const failed = { failed: "Could not reach Shoko." };
    background({
      kept: there([1, 2], false, failed),
      due: there([1, 2], false, failed),
    });
    await openOver();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not reach Shoko. What is here was known before.",
    );
    expect(screen.getByText("You have episodes 1 and 2 of 3.")).toBeVisible();
  });

  it("does not say that it is not there where nothing is known of Shoko", async () => {
    const nothing = { ...not(), failed: "Shoko refused the API key.", asOf: null };
    background({ kept: nothing, due: nothing });
    await openOver();
    const again = await screen.findByRole("button", { name: "Look again" });
    await waitFor(() => expect(again).toBeEnabled());
    expect(screen.getByRole("alert")).toHaveTextContent(
      /^Shoko refused the API key\.$/,
    );
    expect(screen.queryByText("Not in your Shoko.")).not.toBeInTheDocument();
  });

  it("asks nothing of the owner in a private window", async () => {
    background({
      kept: { ...MAYBE, isPrivate: true },
      due: { ...MAYBE, isPrivate: true },
    });
    await openOver();
    expect(
      await screen.findByText("Shoko is not asked for a private window."),
    ).toBeVisible();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
