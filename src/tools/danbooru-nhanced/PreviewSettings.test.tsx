import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { DanbooruNhancedOptions } from "./Options";
import * as settings from "./settings";

beforeEach(() => {
  // Firefox lets the extension into Danbooru.
  vi.spyOn(promised.permissions, "contains").mockResolvedValue(true);
  for (const event of [
    fakeBrowser.permissions.onAdded,
    fakeBrowser.permissions.onRemoved,
  ]) {
    vi.spyOn(event, "addListener").mockImplementation(() => undefined);
    vi.spyOn(event, "removeListener").mockImplementation(() => undefined);
  }
});

async function shown() {
  render(<DanbooruNhancedOptions />);
  await screen.findByRole("list", { name: "The filter bar's controls" });
}

const kept = () => settings.getAll();
const field = (name: string) => screen.getByRole("spinbutton", { name });
// The slider of the row "Volume" (the row and the slider are each a group
// of that name). Base UI shows its thumb once it has measured the track,
// which happy-dom never does, and a hidden element has no name of its own.
function volumeSlider() {
  const [row] = screen.getAllByRole("group", { name: "Volume" });
  return within(row as HTMLElement).getByRole("slider", { hidden: true });
}

describe("the preview's settings", () => {
  it("are shown as they are kept, between the sidebar's and the saved searches", async () => {
    await settings.setSome({
      hoverPreview: false,
      hoverDelay: 250,
      preloadRange: 3,
      imageQuality: "original",
      sound: true,
      volume: 0.4,
      loopVideos: false,
    });
    await shown();

    const headings = screen
      .getAllByRole("heading")
      .map((heading) => heading.textContent);
    const sidebar = headings.indexOf("Sidebar");
    expect(headings.slice(sidebar, sidebar + 4)).toEqual([
      "Sidebar",
      "Preview",
      "Videos",
      "Saved searches",
    ]);
    expect(
      screen.getByRole("switch", { name: "Open when hovering over a thumbnail" }),
    ).not.toBeChecked();
    expect(field("Hover delay")).toHaveValue(250);
    expect(
      screen.getByRole("switch", { name: "Continue to the next or previous page" }),
    ).toBeChecked();
    expect(field("Preload")).toHaveValue(3);
    expect(screen.getByRole("combobox", { name: "Image quality" })).toHaveTextContent(
      "Always the original file",
    );
    expect(screen.getByRole("switch", { name: "Play with sound" })).toBeChecked();
    expect(volumeSlider()).toHaveValue("40");
    expect(screen.getByText("40 %")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Loop videos" })).not.toBeChecked();
  });

  it("keep a switch's change at once", async () => {
    await shown();

    fireEvent.click(
      screen.getByRole("switch", { name: "Open when hovering over a thumbnail" }),
    );
    fireEvent.click(screen.getByRole("switch", { name: "Loop videos" }));

    await vi.waitFor(async () =>
      expect(await kept()).toMatchObject({ hoverPreview: false, loopVideos: false }),
    );
  });

  it("keep a number as it is typed, within its bounds, and show it so once it is left", async () => {
    await shown();
    const delay = field("Hover delay");

    fireEvent.change(delay, { target: { value: "350" } });
    await vi.waitFor(async () => expect((await kept()).hoverDelay).toBe(350));

    // Emptied, it keeps what it had.
    fireEvent.change(delay, { target: { value: "" } });
    fireEvent.change(delay, { target: { value: "20000" } });
    await vi.waitFor(async () => expect((await kept()).hoverDelay).toBe(10_000));
    expect(delay).toHaveValue(20_000);
    fireEvent.blur(delay);
    expect(delay).toHaveValue(10_000);
    expect(screen.getByText("ms · 0 to 10000")).toBeInTheDocument();

    fireEvent.change(field("Preload"), { target: { value: "8" } });
    await vi.waitFor(async () => expect((await kept()).preloadRange).toBe(8));
  });

  it("keep the image quality chosen", async () => {
    await shown();

    fireEvent.click(screen.getByRole("combobox", { name: "Image quality" }));
    const original = await screen.findByRole("option", {
      name: "Always the original file",
    });
    fireEvent.pointerDown(original, { pointerType: "mouse" });
    fireEvent.pointerUp(original, { pointerType: "mouse" });
    fireEvent.click(original);

    await vi.waitFor(async () => expect((await kept()).imageQuality).toBe("original"));
  });

  it("keep the volume, from 0 to 1, as the slider moves", async () => {
    await settings.set("volume", 0.4);
    await shown();
    const volume = volumeSlider();

    fireEvent.keyDown(volume, { key: "ArrowRight" });
    await vi.waitFor(async () => expect((await kept()).volume).toBe(0.41));
    fireEvent.keyDown(volume, { key: "Home" });
    await vi.waitFor(async () => expect((await kept()).volume).toBe(0));
  });

  it("show the picture's text as R in the preview left it, and keep a change", async () => {
    await shown();
    const text = { name: "Show the picture's text" };
    expect(screen.getByRole("switch", text)).not.toBeChecked();

    await settings.set("showText", true);
    await vi.waitFor(() => expect(screen.getByRole("switch", text)).toBeChecked());

    fireEvent.click(screen.getByRole("switch", text));
    await vi.waitFor(async () => expect(await settings.get("showText")).toBe(false));
  });

  it("show the sound as M in the preview or the filter bar's toggle left it", async () => {
    await shown();
    expect(screen.getByRole("switch", { name: "Play with sound" })).not.toBeChecked();

    await settings.set("sound", true);

    await vi.waitFor(() =>
      expect(screen.getByRole("switch", { name: "Play with sound" })).toBeChecked(),
    );
  });
});
