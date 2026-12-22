import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { DanbooruNhancedOptions } from "./Options";
import { SEARCH_FILE_NAME } from "./saved-searches";
import * as settings from "./settings";
import { DEFAULTS } from "./settings";

const SEARCHES = [
  { name: "Scarves", query: "red_scarf" },
  { name: "", query: "lighthouse rating:g" },
  { name: "Harbour", query: "harbor_(place)" },
];

/** Whether Firefox lets the extension into Danbooru, as the page asks it. */
function leaveOnDanbooru(granted: boolean) {
  vi.spyOn(promised.permissions, "contains").mockResolvedValue(granted);
  for (const event of [
    fakeBrowser.permissions.onAdded,
    fakeBrowser.permissions.onRemoved,
  ]) {
    vi.spyOn(event, "addListener").mockImplementation(() => undefined);
    vi.spyOn(event, "removeListener").mockImplementation(() => undefined);
  }
}

async function shown() {
  render(<DanbooruNhancedOptions />);
  await screen.findByRole("list", { name: "The filter bar's controls" });
}

const search = (name: string) => screen.getByRole("listitem", { name });
const kept = () => settings.getAll();

/** Type into the page's search. */
const filter = (typed: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: "Filter the settings" }), {
    target: { value: typed },
  });

/** The saved searches shown, by their names. */
const searchesShown = () =>
  within(screen.getByRole("list", { name: "Saved searches" }))
    .getAllByRole("listitem")
    .map((item) => item.getAttribute("aria-label"));

/** A file the owner picks in the system's dialog, for the file input `label`. */
function pickFile(label: string, text: string, name = "picked.json") {
  const input = screen.getByLabelText(label, { selector: "input" });
  fireEvent.change(input, { target: { files: [new File([text], name)] } });
}

beforeEach(() => {
  leaveOnDanbooru(true);
});

describe("the filter bar's controls", () => {
  it("lists all of them, in the bar's order", async () => {
    await shown();

    const items = within(
      screen.getByRole("list", { name: "The filter bar's controls" }),
    )
      .getAllByRole("listitem")
      .map((item) => item.textContent);
    expect(items).toEqual([
      "Order",
      "Rating",
      "Date",
      "FavoritesOnly shown when signed in.",
      "SpacerPushes what follows it to the right.",
      "Preview toggle",
      "Sound toggle",
      "Saved searches",
    ]);
  });

  it("are found by the page's search as one, by what any of them is called or says", async () => {
    await shown();

    filter("pushes");

    expect(
      within(
        screen.getByRole("list", { name: "The filter bar's controls" }),
      ).getAllByRole("listitem"),
    ).toHaveLength(8);

    filter("lighthouse");

    expect(
      screen.queryByRole("list", { name: "The filter bar's controls" }),
    ).not.toBeInTheDocument();
  });

  it("hides one", async () => {
    await shown();

    fireEvent.click(screen.getByRole("switch", { name: "Show Sound toggle" }));

    await vi.waitFor(async () =>
      expect((await kept()).toolbarItems).toEqual(
        DEFAULTS.toolbarItems.map((item) =>
          item.id === "sound" ? { ...item, visible: false } : item,
        ),
      ),
    );
    expect(screen.getByRole("switch", { name: "Show Sound toggle" })).not.toBeChecked();
  });

  it("moves one with the keys", async () => {
    await shown();

    fireEvent.keyDown(screen.getByRole("button", { name: "Move Spacer" }), {
      key: "End",
    });

    await vi.waitFor(async () =>
      expect((await kept()).toolbarItems.map((item) => item.id)).toEqual([
        "order",
        "rating",
        "date",
        "favorites",
        "preview",
        "sound",
        "saved",
        "spacer",
      ]),
    );
    expect(screen.getByRole("button", { name: "Move Spacer" })).toHaveFocus();
    expect(screen.getByText("Spacer, place 8 of 8")).toBeInTheDocument();
  });
});

it("turns the buttons beside the tags off", async () => {
  await shown();

  fireEvent.click(screen.getByRole("switch", { name: "+ and − beside the tags" }));

  await vi.waitFor(async () => expect((await kept()).tagButtons).toBe(false));
});

describe("the saved searches", () => {
  beforeEach(async () => {
    await settings.set("savedSearches", SEARCHES);
  });

  it("are listed by their names, or their queries where they have none", async () => {
    await shown();

    expect(
      within(screen.getByRole("list", { name: "Saved searches" }))
        .getAllByRole("listitem")
        .map((item) => item.getAttribute("aria-label")),
    ).toEqual(["Scarves", "lighthouse rating:g", "Harbour"]);
    expect(
      within(search("Scarves")).getByRole("textbox", { name: "Query" }),
    ).toHaveValue("red_scarf");
  });

  it("are found by the page's search by their names and their queries", async () => {
    await shown();

    filter("HARBOUR");

    expect(searchesShown()).toEqual(["Harbour"]);

    filter("rating:g");

    expect(searchesShown()).toEqual(["lighthouse rating:g"]);

    filter("red scarf");

    expect(searchesShown()).toEqual(["Scarves"]);
  });

  it("keep one in sight while it is changed, and are not moved, while the page's search holds something", async () => {
    await shown();
    filter("scarf");
    const query = within(search("Scarves")).getByRole("textbox", { name: "Query" });

    fireEvent.change(query, { target: { value: "blue_hat" } });
    fireEvent.blur(query);

    await vi.waitFor(async () =>
      expect((await kept()).savedSearches[0]).toEqual({
        name: "Scarves",
        query: "blue_hat",
      }),
    );
    expect(searchesShown()).toEqual(["Scarves"]);
    expect(
      within(search("Scarves")).queryByRole("button", { name: "Move Scarves" }),
    ).not.toBeInTheDocument();

    filter("");

    expect(
      within(search("Scarves")).getByRole("button", { name: "Move Scarves" }),
    ).toBeInTheDocument();
  });

  it("are renamed where they stand, once the field is left", async () => {
    await shown();
    const name = within(search("lighthouse rating:g")).getByRole("textbox", {
      name: "Name",
    });

    fireEvent.change(name, { target: { value: "  Lights " } });
    fireEvent.blur(name);

    await vi.waitFor(async () =>
      expect((await kept()).savedSearches[1]).toEqual({
        name: "Lights",
        query: "lighthouse rating:g",
      }),
    );
    expect(search("Lights")).toBeInTheDocument();
  });

  it("keep a name once and a query always, and Escape puts back what is kept", async () => {
    await shown();
    const row = search("Harbour");
    const name = within(row).getByRole("textbox", { name: "Name" });
    const query = within(row).getByRole("textbox", { name: "Query" });

    fireEvent.change(name, { target: { value: "Scarves" } });
    fireEvent.keyDown(name, { key: "Enter" });
    expect(within(row).getByRole("alert")).toHaveTextContent(
      "Another saved search has this name.",
    );
    expect(name).toHaveAttribute("aria-invalid", "true");

    fireEvent.keyDown(name, { key: "Escape" });
    expect(name).toHaveValue("Harbour");
    expect(within(row).queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.change(query, { target: { value: "  " } });
    fireEvent.blur(query);
    expect(within(row).getByRole("alert")).toHaveTextContent(
      "The query can't be empty.",
    );
    expect(query).toHaveAttribute("aria-invalid", "true");
    expect((await kept()).savedSearches).toEqual(SEARCHES);
  });

  it("are deleted after a question, and kept where it is answered no", async () => {
    await shown();

    fireEvent.click(screen.getByRole("button", { name: "Delete Scarves" }));
    const question = await screen.findByRole("dialog", { name: 'Delete "Scarves"?' });
    fireEvent.click(within(question).getByRole("button", { name: "Cancel" }));
    expect((await kept()).savedSearches).toEqual(SEARCHES);

    fireEvent.click(screen.getByRole("button", { name: "Delete Scarves" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }),
    );

    await vi.waitFor(async () =>
      expect((await kept()).savedSearches).toEqual(SEARCHES.slice(1)),
    );
    expect(await screen.findByText('Deleted "Scarves".')).toBeInTheDocument();
  });

  it("are added at the end, the new row's query taking the focus, and kept once it has one", async () => {
    await shown();
    const add = screen.getByRole("button", { name: "Add a saved search" });

    fireEvent.click(add);
    fireEvent.click(add);

    expect(screen.getAllByRole("listitem", { name: "New saved search" })).toHaveLength(
      1,
    );
    const row = search("New saved search");
    const name = within(row).getByRole("textbox", { name: "Name" });
    const query = within(row).getByRole("textbox", { name: "Query" });
    expect(query).toHaveFocus();

    // The name first, then the query: the row stays while the focus goes between them.
    act(() => name.focus());
    fireEvent.change(name, { target: { value: " Cats " } });
    act(() => query.focus());
    expect(search("New saved search")).toBe(row);
    expect((await kept()).savedSearches).toEqual(SEARCHES);

    fireEvent.change(query, { target: { value: "two_cats" } });
    fireEvent.blur(query);

    await vi.waitFor(async () =>
      expect((await kept()).savedSearches).toEqual([
        ...SEARCHES,
        { name: "Cats", query: "two_cats" },
      ]),
    );
    expect(search("Cats")).toBe(row);
  });

  it("show one added or duplicated while the page's search holds something, and keep it in sight once it is kept", async () => {
    await shown();
    filter("harbour");

    fireEvent.click(screen.getByRole("button", { name: "Add a saved search" }));
    const query = within(search("New saved search")).getByRole("textbox", {
      name: "Query",
    });
    expect(query).toHaveFocus();
    fireEvent.change(query, { target: { value: "two_cats" } });
    fireEvent.blur(query);

    await vi.waitFor(async () =>
      expect((await kept()).savedSearches).toHaveLength(SEARCHES.length + 1),
    );
    expect(searchesShown()).toEqual(["Harbour", "two_cats"]);

    // Shown as it was added, the copy of it as it is made.
    fireEvent.click(screen.getByRole("button", { name: "Duplicate two_cats" }));

    await vi.waitFor(() =>
      expect(searchesShown()).toEqual(["Harbour", "two_cats", "two_cats - COPY"]),
    );
  });

  it("keep their rules for a new row: a query, and a name once", async () => {
    await shown();
    fireEvent.click(screen.getByRole("button", { name: "Add a saved search" }));
    const row = search("New saved search");
    const name = within(row).getByRole("textbox", { name: "Name" });
    const query = within(row).getByRole("textbox", { name: "Query" });

    fireEvent.keyDown(query, { key: "Enter" });
    expect(within(row).getByRole("alert")).toHaveTextContent(
      "The query can't be empty.",
    );

    fireEvent.change(name, { target: { value: "Scarves" } });
    fireEvent.change(query, { target: { value: "two_cats" } });
    fireEvent.blur(query);

    expect(within(row).getByRole("alert")).toHaveTextContent(
      "Another saved search has this name.",
    );
    expect(search("New saved search")).toBe(row);
    expect((await kept()).savedSearches).toEqual(SEARCHES);
  });

  it("let a new row go that is left without a query, or on Escape, keeping nothing of it", async () => {
    await shown();
    const add = screen.getByRole("button", { name: "Add a saved search" });

    fireEvent.click(add);
    fireEvent.change(
      within(search("New saved search")).getByRole("textbox", { name: "Name" }),
      { target: { value: "Cats" } },
    );
    act(() => screen.getByRole("button", { name: "Export" }).focus());
    expect(
      screen.queryByRole("listitem", { name: "New saved search" }),
    ).not.toBeInTheDocument();

    // Escape lets it go with what is typed: nothing of it was kept.
    fireEvent.click(add);
    const query = within(search("New saved search")).getByRole("textbox", {
      name: "Query",
    });
    fireEvent.change(query, { target: { value: "two_cats" } });
    fireEvent.keyDown(query, { key: "Escape" });
    expect(
      screen.queryByRole("listitem", { name: "New saved search" }),
    ).not.toBeInTheDocument();
    expect(add).toHaveFocus();
    expect((await kept()).savedSearches).toEqual(SEARCHES);
  });

  it("are duplicated right below themselves, under the next name that is free, and kept", async () => {
    await shown();

    fireEvent.click(screen.getByRole("button", { name: "Duplicate Scarves" }));

    await vi.waitFor(async () =>
      expect((await kept()).savedSearches).toEqual([
        SEARCHES[0],
        { name: "Scarves - COPY", query: "red_scarf" },
        SEARCHES[1],
        SEARCHES[2],
      ]),
    );
    expect(
      within(search("Scarves - COPY")).getByRole("textbox", { name: "Name" }),
    ).toHaveFocus();
    expect(
      await screen.findByText('Duplicated "Scarves" as "Scarves - COPY".'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Duplicate Scarves" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Duplicate lighthouse rating:g" }),
    );

    await vi.waitFor(async () =>
      expect((await kept()).savedSearches).toEqual([
        SEARCHES[0],
        { name: "Scarves - COPY 2", query: "red_scarf" },
        { name: "Scarves - COPY", query: "red_scarf" },
        SEARCHES[1],
        { name: "lighthouse rating:g - COPY", query: "lighthouse rating:g" },
        SEARCHES[2],
      ]),
    );
    expect(
      within(screen.getByRole("list", { name: "Saved searches" }))
        .getAllByRole("listitem")
        .map((item) => item.getAttribute("aria-label")),
    ).toEqual([
      "Scarves",
      "Scarves - COPY 2",
      "Scarves - COPY",
      "lighthouse rating:g",
      "lighthouse rating:g - COPY",
      "Harbour",
    ]);
  });

  it("show a search saved on Danbooru as it is saved", async () => {
    await shown();

    await settings.set("savedSearches", [
      ...SEARCHES,
      { name: "New", query: "two_cats" },
    ]);

    expect(await screen.findByRole("listitem", { name: "New" })).toBeInTheDocument();
  });

  it("say where one is saved while there is none", async () => {
    await settings.set("savedSearches", []);
    await shown();

    expect(screen.getByText(/Searches are saved on Danbooru/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export" })).toBeDisabled();
  });

  it("are merged with the user script's file, a name there taking its query", async () => {
    await shown();

    pickFile(
      "The user script's file of saved searches",
      JSON.stringify([
        { name: "Harbour", query: "harbor_(place) boats" },
        { query: "two_cats" },
      ]),
      "danbooru_saved_searches.json",
    );
    expect(
      await screen.findByText(/Found 2 saved searches in danbooru_saved_searches.json/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Import" }));

    await vi.waitFor(async () =>
      expect((await kept()).savedSearches).toEqual([
        SEARCHES[0],
        SEARCHES[1],
        { name: "Harbour", query: "harbor_(place) boats" },
        { name: "", query: "two_cats" },
      ]),
    );
  });

  it("refuse a file that is no list of saved searches", async () => {
    await shown();

    pickFile(
      "The user script's file of saved searches",
      '{"savedSearches": []}',
      "x.json",
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "x.json is not the user script's file of saved searches",
    );
    expect(screen.queryByRole("button", { name: "Import" })).not.toBeInTheDocument();
  });

  it("are exported as the user script's file", async () => {
    const made = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:the-file");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    await shown();

    fireEvent.click(screen.getByRole("button", { name: "Export" }));

    const file = made.mock.calls[0]?.[0] as Blob;
    expect(JSON.parse(await file.text())).toEqual(SEARCHES);
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toBe(SEARCH_FILE_NAME);
    expect(link.href).toBe("blob:the-file");
  });
});

describe("the import from the user script", () => {
  const VALUES = {
    ts: 1_766_000_000_000,
    data: {
      savedSearches: [{ name: "From the script", query: "rating:g lighthouse" }],
      tagButtons: false,
      hoverDelay: 250,
    },
  };

  it("says what it found, and keeps it only on Import", async () => {
    await settings.set("savedSearches", SEARCHES);
    await shown();

    fireEvent.change(screen.getByRole("textbox", { name: "Tampermonkey's values" }), {
      target: { value: JSON.stringify(VALUES) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Read" }));

    expect(
      screen.getByText(
        /Found 1 saved search and the settings of the buttons beside the tags and the delay before the preview\./,
      ),
    ).toBeInTheDocument();
    expect((await kept()).tagButtons).toBe(true);

    const how = screen.getByRole("combobox", { name: "Its saved searches" });
    fireEvent.click(how);
    const replace = await screen.findByRole("option", {
      name: "Replace the list with them",
    });
    fireEvent.pointerDown(replace, { pointerType: "mouse" });
    fireEvent.pointerUp(replace, { pointerType: "mouse" });
    fireEvent.click(replace);
    await vi.waitFor(() => expect(how).toHaveTextContent("Replace the list with them"));
    fireEvent.click(screen.getByRole("button", { name: "Import" }));

    await vi.waitFor(async () =>
      expect(await kept()).toEqual({
        ...DEFAULTS,
        savedSearches: VALUES.data.savedSearches,
        tagButtons: false,
        hoverDelay: 250,
      }),
    );
    expect(await screen.findByText(/^Imported 1 saved search/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Tampermonkey's values" })).toHaveValue(
      "",
    );
  });

  it("reads a file of them", async () => {
    await shown();

    pickFile("A file of Tampermonkey's values", JSON.stringify(VALUES), "values.json");

    expect(await screen.findByText(/^Found 1 saved search/)).toBeInTheDocument();
  });

  it("says why it found nothing", async () => {
    await shown();
    const field = screen.getByRole("textbox", { name: "Tampermonkey's values" });

    fireEvent.change(field, { target: { value: "savedSearches = []" } });
    fireEvent.click(screen.getByRole("button", { name: "Read" }));

    expect(screen.getByRole("alert")).toHaveTextContent("This is not JSON.");
    expect(field).toHaveAttribute("aria-invalid", "true");
  });
});

describe("the leave to run on Danbooru", () => {
  it("says nothing where Firefox gives it", async () => {
    await shown();

    expect(
      screen.queryByRole("button", { name: "Allow it on Danbooru" }),
    ).not.toBeInTheDocument();
  });

  it("is asked for again from the click itself, where it was taken away", async () => {
    leaveOnDanbooru(false);
    const request = vi.spyOn(promised.permissions, "request").mockResolvedValue(true);
    await shown();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Firefox does not let the extension into danbooru.donmai.us",
    );
    fireEvent.click(screen.getByRole("button", { name: "Allow it on Danbooru" }));

    // Firefox asks the owner only for a request made while it handles the click.
    expect(request).toHaveBeenCalledWith({ origins: ["https://danbooru.donmai.us/*"] });
    await vi.waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});
