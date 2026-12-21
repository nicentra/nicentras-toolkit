import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promised } from "../../../test/browser";
import { postsPage, showDanbooru } from "../../../test/danbooru";
import * as settings from "../settings";
import { DEFAULTS } from "../settings";
import { start } from "./main";

let stop: AbortController;
beforeEach(() => {
  stop = new AbortController();
});
// The preview's listeners on the document go with the test.
afterEach(() => stop.abort());

const field = (label: string) =>
  [...document.querySelectorAll(".dbx-field-label")].find(
    (el) => el.textContent === label,
  );

describe("the tool in Danbooru's page", () => {
  it("is drawn as the settings say", async () => {
    await settings.setSome({
      toolbarItems: DEFAULTS.toolbarItems.map((item) =>
        item.id === "order" ? { ...item, visible: false } : item,
      ),
      tagButtons: false,
    });
    showDanbooru(postsPage());

    await start({ signal: stop.signal });

    expect(field("Order")).toBeUndefined();
    expect(field("Rating")).toBeDefined();
    expect(document.documentElement).toHaveClass("dbx-ui", "dbx-no-tag-buttons");
  });

  it("takes a change of the settings at once", async () => {
    showDanbooru(postsPage({ tags: "lighthouse" }));
    await start({ signal: stop.signal });
    expect(document.documentElement).not.toHaveClass("dbx-no-tag-buttons");

    await settings.setSome({
      tagButtons: false,
      toolbarItems: DEFAULTS.toolbarItems.map((item) =>
        item.id === "date" ? { ...item, visible: false } : item,
      ),
      savedSearches: [{ name: "Lights", query: "lighthouse" }],
    });

    await expect.poll(() => field("Date")).toBeUndefined();
    expect(document.documentElement).toHaveClass("dbx-no-tag-buttons");
    expect(screen.getByRole("button", { name: /lights/i })).toBeInTheDocument();
  });

  it("draws the preview's toggles where the settings put them, and keeps their change", async () => {
    await settings.setSome({
      toolbarItems: [
        { id: "sound", visible: true },
        { id: "order", visible: true },
        { id: "preview", visible: false },
        ...DEFAULTS.toolbarItems.filter(
          (item) => !["sound", "order", "preview"].includes(item.id),
        ),
      ],
      sound: false,
    });
    showDanbooru(postsPage());
    await start({ signal: stop.signal });

    const filters = document.querySelector(".dbx-filters");
    expect(filters?.firstElementChild).toHaveTextContent("Muted");
    expect(filters?.children[1]).toBe(field("Order")?.parentElement);
    expect(screen.queryByRole("button", { name: /^Preview/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Muted", pressed: false }));

    expect(screen.getByRole("button", { name: "Sound", pressed: true })).toBeVisible();
    expect(await settings.get("sound")).toBe(true);
  });

  it("asks the background script to open the options page from the gear", async () => {
    const sent = vi.spyOn(promised.runtime, "sendMessage").mockResolvedValue(undefined);
    showDanbooru(postsPage());
    await start({ signal: stop.signal });

    fireEvent.click(screen.getByRole("button", { name: "Danbooru nHanced settings" }));

    expect(sent).toHaveBeenCalledWith({ tool: "danbooru-nhanced", ask: "openOptions" });
  });

  it("says so where the options page could not be opened", async () => {
    vi.spyOn(promised.runtime, "sendMessage").mockRejectedValue(new Error("no answer"));
    showDanbooru(postsPage());
    await start({ signal: stop.signal });

    fireEvent.click(screen.getByRole("button", { name: "Danbooru nHanced settings" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "The extension's options could not be opened.",
    );
  });
});
