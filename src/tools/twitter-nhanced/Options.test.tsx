import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { TwitterNhancedOptions } from "./Options";
import { countSeen, writeSeen } from "./seen";
import * as settings from "./settings";

/** Whether Firefox lets the extension into X, as the page asks it. */
function leaveOnX(granted: boolean) {
  vi.spyOn(promised.permissions, "contains").mockResolvedValue(granted);
  for (const event of [
    fakeBrowser.permissions.onAdded,
    fakeBrowser.permissions.onRemoved,
  ]) {
    vi.spyOn(event, "addListener").mockImplementation(() => undefined);
    vi.spyOn(event, "removeListener").mockImplementation(() => undefined);
  }
}

beforeEach(() => leaveOnX(true));

async function shown() {
  render(<TwitterNhancedOptions />);
  await screen.findByRole("combobox", { name: "Link's address" });
}

const kept = () => settings.getAll();

/** Pick an option of the select `name`, as the pointer does. */
async function choose(name: string, option: string) {
  fireEvent.click(screen.getByRole("combobox", { name }));
  const item = await screen.findByRole("option", { name: option });
  fireEvent.pointerDown(item, { pointerType: "mouse" });
  fireEvent.pointerUp(item, { pointerType: "mouse" });
  fireEvent.click(item);
}

describe("the share button's settings", () => {
  it("are shown as they are kept", async () => {
    await settings.setSome({ linkHost: "fixvx.com", follow: false });
    await shown();

    expect(screen.getByRole("combobox", { name: "Link's address" })).toHaveTextContent(
      "fixvx.com: the Twitter post, its pictures and videos in Discord",
    );
    expect(screen.getByRole("switch", { name: "Follow the poster" })).not.toBeChecked();
  });

  it("keep the link's address chosen, each saying what it is for", async () => {
    await shown();

    await choose(
      "Link's address",
      "fixupx.com: the Twitter post, its pictures and videos in Discord",
    );

    await vi.waitFor(async () => expect((await kept()).linkHost).toBe("fixupx.com"));
  });

  it("keep the follow turned off", async () => {
    await shown();

    fireEvent.click(screen.getByRole("switch", { name: "Follow the poster" }));

    await vi.waitFor(async () => expect((await kept()).follow).toBe(false));
  });

  it("are found by the page's search, by what a choice is for", async () => {
    await shown();

    fireEvent.change(screen.getByRole("textbox", { name: "Filter the settings" }), {
      target: { value: "discord" },
    });

    expect(screen.getByRole("combobox", { name: "Link's address" })).toBeVisible();
    expect(screen.queryByRole("switch", { name: "Follow the poster" })).toBeNull();
  });
});

describe("the leave to run on Twitter", () => {
  it("is asked for again, from the click, where it was taken away", async () => {
    leaveOnX(false);
    const request = vi.spyOn(promised.permissions, "request").mockResolvedValue(true);
    await shown();

    fireEvent.click(await screen.findByRole("button", { name: "Allow it on Twitter" }));

    expect(request).toHaveBeenCalledExactlyOnceWith({ origins: ["https://x.com/*"] });
  });
});

describe("the posts it remembers", () => {
  const LIKED = { liked: true, retweeted: false };
  const BOTH = { liked: true, retweeted: true };

  /** The row of what is remembered. */
  const row = () =>
    screen.getByRole("group", { name: "Posts seen liked or retweeted" });

  it("says how many it remembers, and what for", async () => {
    await writeSeen(
      new Map([
        ["1870000000000000001", LIKED],
        ["1870000000000000002", BOTH],
      ]),
    );
    await shown();

    expect(await within(row()).findByText("2 posts")).toBeInTheDocument();
    expect(row()).toHaveTextContent(
      "So that Danbooru nHanced's preview can show them.",
    );
  });

  it("follows what a tab of Twitter writes down meanwhile", async () => {
    await shown();
    expect(await within(row()).findByText("0 posts")).toBeInTheDocument();
    expect(within(row()).getByRole("button", { name: "Forget them" })).toBeDisabled();

    await writeSeen(new Map([["1870000000000000001", LIKED]]));

    expect(await within(row()).findByText("1 post")).toBeInTheDocument();
  });

  it("forgets them all once asked, and not before", async () => {
    await writeSeen(
      new Map([
        ["1870000000000000001", LIKED],
        ["1870000000000000002", BOTH],
      ]),
    );
    await settings.setSome({ follow: false });
    await shown();
    await within(row()).findByText("2 posts");

    fireEvent.click(within(row()).getByRole("button", { name: "Forget them" }));
    const question = await screen.findByRole("dialog", {
      name: "Forget the 2 posts it remembers?",
    });
    fireEvent.click(within(question).getByRole("button", { name: "Cancel" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await countSeen()).toBe(2);

    fireEvent.click(within(row()).getByRole("button", { name: "Forget them" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Forget them",
      }),
    );

    expect(await within(row()).findByText("0 posts")).toBeInTheDocument();
    expect(await countSeen()).toBe(0);
    // The settings stay.
    expect((await kept()).follow).toBe(false);
  });

  it("are found by the page's search, by what they are for", async () => {
    await shown();

    fireEvent.change(screen.getByRole("textbox", { name: "Filter the settings" }), {
      target: { value: "danbooru" },
    });

    expect(row()).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "Link's address" })).toBeNull();
  });
});
