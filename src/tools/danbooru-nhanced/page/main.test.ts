import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { promised } from "../../../test/browser";
import { postsPage, showDanbooru } from "../../../test/danbooru";
import * as settings from "../settings";
import { DEFAULTS } from "../settings";
import { start } from "./main";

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

    await start();

    expect(field("Order")).toBeUndefined();
    expect(field("Rating")).toBeDefined();
    expect(document.documentElement).toHaveClass("dbx-ui", "dbx-no-tag-buttons");
  });

  it("takes a change of the settings at once", async () => {
    showDanbooru(postsPage({ tags: "lighthouse" }));
    await start();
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

  it("asks the background script to open the options page from the gear", async () => {
    const sent = vi.spyOn(promised.runtime, "sendMessage").mockResolvedValue(undefined);
    showDanbooru(postsPage());
    await start();

    fireEvent.click(screen.getByRole("button", { name: "Danbooru nHanced settings" }));

    expect(sent).toHaveBeenCalledWith({ tool: "danbooru-nhanced", ask: "openOptions" });
  });

  it("says so where the options page could not be opened", async () => {
    vi.spyOn(promised.runtime, "sendMessage").mockRejectedValue(new Error("no answer"));
    showDanbooru(postsPage());
    await start();

    fireEvent.click(screen.getByRole("button", { name: "Danbooru nHanced settings" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "The extension's options could not be opened.",
    );
  });
});
