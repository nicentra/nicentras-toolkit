import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { PixivNhancedOptions } from "./Options";
import * as settings from "./settings";

/** Whether Firefox lets the extension into pixiv, as the page asks it. */
function leaveOnPixiv(granted: boolean) {
  vi.spyOn(promised.permissions, "contains").mockResolvedValue(granted);
  for (const event of [
    fakeBrowser.permissions.onAdded,
    fakeBrowser.permissions.onRemoved,
  ]) {
    vi.spyOn(event, "addListener").mockImplementation(() => undefined);
    vi.spyOn(event, "removeListener").mockImplementation(() => undefined);
  }
}

beforeEach(() => leaveOnPixiv(true));

async function shown() {
  render(<PixivNhancedOptions />);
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
    await settings.setSome({ linkHost: "www.phixiv.net", follow: false });
    await shown();

    expect(screen.getByRole("combobox", { name: "Link's address" })).toHaveTextContent(
      "phixiv.net: the artwork shown in Discord",
    );
    expect(screen.getByRole("switch", { name: "Follow the artist" })).not.toBeChecked();
  });

  it("keep the link's address chosen, each saying what it is", async () => {
    await shown();

    await choose("Link's address", "phixiv.net: the artwork shown in Discord");

    await vi.waitFor(async () =>
      expect((await kept()).linkHost).toBe("www.phixiv.net"),
    );
  });

  it("keep the follow turned off", async () => {
    await shown();

    fireEvent.click(screen.getByRole("switch", { name: "Follow the artist" }));

    await vi.waitFor(async () => expect((await kept()).follow).toBe(false));
  });

  it("are found by the page's search, by what a choice is", async () => {
    await shown();

    fireEvent.change(screen.getByRole("textbox", { name: "Filter the settings" }), {
      target: { value: "discord" },
    });

    expect(screen.getByRole("combobox", { name: "Link's address" })).toBeVisible();
    expect(screen.queryByRole("switch", { name: "Follow the artist" })).toBeNull();
  });
});

describe("the preview's settings", () => {
  const field = (name: string) => screen.getByRole("spinbutton", { name });
  const flag = (name: string) => screen.getByRole("switch", { name });

  it("are shown as they are kept, above the share button's", async () => {
    await settings.setSome({
      hoverPreview: false,
      hoverDelay: 250,
      crossPage: false,
      preloadRange: 3,
      imageQuality: "original",
      tagTranslations: false,
    });
    await shown();

    const headings = screen
      .getAllByRole("heading")
      .map((heading) => heading.textContent);
    expect(headings.slice(-2)).toEqual(["Preview", "Share button"]);
    expect(flag("Open when hovering over a thumbnail")).not.toBeChecked();
    expect(field("Hover delay")).toHaveValue(250);
    expect(flag("Continue to the next or previous page")).not.toBeChecked();
    expect(field("Preload")).toHaveValue(3);
    expect(screen.getByRole("combobox", { name: "Image quality" })).toHaveTextContent(
      "Always the original file",
    );
    expect(flag("Show tags in English")).not.toBeChecked();
  });

  it("keep each change at once", async () => {
    await shown();

    fireEvent.click(flag("Open when hovering over a thumbnail"));
    fireEvent.click(flag("Continue to the next or previous page"));
    fireEvent.click(flag("Show tags in English"));
    fireEvent.change(field("Hover delay"), { target: { value: "20000" } });
    fireEvent.change(field("Preload"), { target: { value: "4" } });
    await choose("Image quality", "Always the original file");

    await vi.waitFor(async () =>
      expect(await kept()).toMatchObject({
        hoverPreview: false,
        crossPage: false,
        hoverDelay: 10_000,
        preloadRange: 4,
        imageQuality: "original",
        tagTranslations: false,
      }),
    );
  });
});

describe("the leave to run on pixiv", () => {
  it("is asked for again, from the click, where it was taken away", async () => {
    leaveOnPixiv(false);
    const request = vi.spyOn(promised.permissions, "request").mockResolvedValue(true);
    await shown();

    expect(
      await screen.findByText(/Firefox does not let the extension into pixiv/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Allow it on pixiv" }));

    expect(request).toHaveBeenCalledExactlyOnceWith({
      origins: ["https://www.pixiv.net/*"],
    });
  });
});
