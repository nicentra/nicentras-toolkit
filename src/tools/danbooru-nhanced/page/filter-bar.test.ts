import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { postsPage, showDanbooru } from "../../../test/danbooru";
import { userOf } from "../query";
import * as settings from "../settings";
import { DEFAULTS, type Settings } from "../settings";
import { initFilterBar } from "./filter-bar";
import { popover } from "./overlays";

/** The bar on a posts page that searched `tags`, with `kept` as the settings. */
function bar({
  tags = "",
  kept = {},
  signedIn = true,
}: {
  tags?: string;
  kept?: Partial<Pick<Settings, "savedSearches" | "toolbarItems">>;
  signedIn?: boolean;
} = {}) {
  showDanbooru(postsPage({ tags, ...(signedIn ? {} : { user: null }) }));
  const settingsNow = {
    savedSearches: DEFAULTS.savedSearches,
    toolbarItems: DEFAULTS.toolbarItems,
    ...kept,
  };
  const onManage = vi.fn();
  const made = initFilterBar({
    user: userOf(document.body),
    kept: settingsNow,
    onManage,
  });
  if (!made) throw new Error("The bar was not made.");
  const input = screen.getByRole<HTMLInputElement>("textbox", {
    name: /shortcut is q/i,
  });
  const submitted: string[] = [];
  input.form?.addEventListener("submit", (event) => {
    event.preventDefault();
    submitted.push(input.value);
  });
  return { made, input, onManage, submitted, settingsNow };
}

/** Type `value` into the search field, as the owner would. */
function type(input: HTMLInputElement, value: string) {
  input.value = value;
  fireEvent.input(input);
}

const filters = () => document.querySelector<HTMLElement>(".dbx-filters");
const pill = (name: RegExp) => screen.getByRole("button", { name });

beforeEach(() => {
  popover.close();
});

describe("the filter bar", () => {
  it("takes the site's search form to the top of the main column", () => {
    bar();

    const toolbar = document.getElementById("dbx-toolbar");
    expect(document.getElementById("page")?.firstElementChild).toBe(toolbar);
    expect(toolbar).toContainElement(document.getElementById("search-box-form"));
    expect(document.getElementById("search-box")).toHaveClass("dbx-hidden");
  });

  it("shows in its controls what the search field says, as it is typed", () => {
    const { input } = bar({ tags: "red_scarf" });

    type(input, "order:score red_scarf rating:g,s -rating:e fav:stand_in_owner");

    expect(pill(/score/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "General: included" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sensitive: included" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Explicit: excluded" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Questionable: any" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mine" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("writes a control's part of the query and keeps the rest where it was", () => {
    const { input } = bar({ tags: "red_scarf -two_cats" });

    fireEvent.click(screen.getByRole("button", { name: "Explicit: any" }));
    fireEvent.click(screen.getByRole("button", { name: "General: any" }), {
      shiftKey: true,
    });
    fireEvent.click(screen.getByRole("button", { name: "Not mine" }));

    expect(input.value).toBe(
      "-fav:stand_in_owner rating:e -rating:g red_scarf -two_cats",
    );
  });

  it("cycles a rating through included, excluded and either", () => {
    const { input } = bar();
    const chip = () => screen.getByRole("button", { name: /^Questionable:/ });

    fireEvent.click(chip());
    expect(input.value).toBe("rating:q");
    fireEvent.click(chip());
    expect(input.value).toBe("-rating:q");
    fireEvent.click(chip());
    expect(input.value).toBe("");
  });

  it("picks an order from its menu", () => {
    const { input } = bar({ tags: "red_scarf" });

    fireEvent.click(pill(/default/i));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Favcount" }));

    expect(input.value).toBe("order:favcount red_scarf");
  });

  it("searches the canonical form of what was typed", () => {
    const { input, submitted } = bar();

    type(input, "red_scarf  RATING:S order:score rating:g");
    fireEvent.submit(input.form as HTMLFormElement);

    expect(submitted).toEqual(["order:score rating:s,g red_scarf"]);
  });

  it("wraps what is selected in parentheses, and steps over a closing one", () => {
    const { input } = bar();
    type(input, "a b");
    input.setSelectionRange(2, 3);

    fireEvent.keyDown(input, { key: "(" });
    expect(input.value).toBe("a (b)");
    expect([input.selectionStart, input.selectionEnd]).toEqual([3, 4]);

    input.setSelectionRange(4, 4);
    fireEvent.keyDown(input, { key: ")" });
    expect(input.value).toBe("a (b)");
    expect(input.selectionStart).toBe(5);
  });

  it("offers the favourites only to someone signed in", () => {
    bar({ signedIn: false });

    expect(screen.queryByRole("group", { name: "Favorites" })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Ratings" })).toBeInTheDocument();
  });

  it("lays out its controls in the order the settings say, without the hidden", () => {
    const { made, settingsNow } = bar();
    const labels = () =>
      [...(filters()?.children ?? [])].map(
        (child) =>
          child.querySelector(".dbx-field-label")?.textContent ??
          (child.classList.contains("dbx-spacer") ? "spacer" : child.textContent),
      );
    expect(labels()).toEqual([
      "Order",
      "Rating",
      "Date",
      "Favorites",
      "spacer",
      "Saved searches",
    ]);

    settingsNow.toolbarItems = [
      { id: "saved", visible: true },
      { id: "date", visible: true },
      { id: "order", visible: false },
      { id: "rating", visible: true },
      { id: "favorites", visible: false },
      { id: "spacer", visible: true },
      { id: "preview", visible: true },
      { id: "sound", visible: true },
    ];
    made.arrange();

    expect(labels()).toEqual(["Saved searches", "Date", "Rating", "spacer"]);
  });

  it("names the saved search that is being looked at, and marks it in its menu", () => {
    bar({
      tags: "rating:g red_scarf",
      kept: {
        savedSearches: [
          { name: "Scarves", query: "red_scarf rating:g" },
          { name: "", query: "lighthouse" },
        ],
      },
    });

    fireEvent.click(pill(/scarves/i));

    const menu = screen.getByRole("menu");
    expect(
      within(menu).getByRole("menuitemradio", { name: /scarves/i }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      within(menu).getByRole("menuitemradio", { name: "lighthouse" }),
    ).toHaveAttribute("href", "/posts?tags=lighthouse");
  });

  it("filters the saved searches by name and by query", () => {
    bar({
      kept: {
        savedSearches: [
          { name: "Scarves", query: "red_scarf" },
          { name: "Harbour", query: "harbor_(place) lighthouse" },
        ],
      },
    });
    fireEvent.click(pill(/saved searches/i));

    fireEvent.input(screen.getByRole("searchbox", { name: "Filter saved searches" }), {
      target: { value: "LIGHT" },
    });

    expect(
      screen.getAllByRole("menuitemradio").map((item) => item.textContent),
    ).toEqual(["Harbourharbor_(place) lighthouse"]);
  });

  it("sends the owner to the options page to manage the searches", () => {
    const { onManage } = bar();

    fireEvent.click(pill(/saved searches/i));
    fireEvent.click(screen.getByRole("button", { name: "Manage…" }));

    expect(onManage).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("saves the current search under a name, overwriting one of that name", async () => {
    await settings.set("savedSearches", [{ name: "Scarves", query: "two_cats" }]);
    const { input, settingsNow } = bar({
      tags: "red_scarf rating:g",
      kept: { savedSearches: [{ name: "Scarves", query: "two_cats" }] },
    });

    fireEvent.click(pill(/saved searches/i));
    fireEvent.click(screen.getByRole("button", { name: "Save current…" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("textbox", { name: "Query" })).toHaveValue(
      "rating:g red_scarf",
    );
    fireEvent.input(within(dialog).getByRole("textbox", { name: "Name" }), {
      target: { value: "Scarves" },
    });
    expect(dialog).toHaveTextContent(
      '"Scarves" already exists with the query "two_cats"',
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Overwrite" }));

    await vi.waitFor(async () =>
      expect(await settings.get("savedSearches")).toEqual([
        { name: "Scarves", query: "rating:g red_scarf" },
      ]),
    );
    expect(settingsNow.savedSearches).toEqual([
      { name: "Scarves", query: "rating:g red_scarf" },
    ]);
    expect(pill(/scarves/i)).toBeInTheDocument();
    expect(input.value).toBe("red_scarf rating:g");
  });
});
