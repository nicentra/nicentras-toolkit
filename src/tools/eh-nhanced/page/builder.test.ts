import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { promised } from "../../../test/browser";
import { searchPage } from "../../../test/e-hentai";
import { showPage } from "../../../test/show-page";
import * as settings from "../settings";
import { start } from "./main";

const LISTS = {
  artists: ["someone", "Another One"],
  content: ["f:stockings", "f:glasses", "m:muscle", "x:group", "p:touhou"],
  formats: ["artbook", "full color"],
  languages: ["korean", "rewrite"],
};

const field = () => document.getElementById("f_search") as HTMLInputElement;
const dialog = () => screen.getByRole("dialog", { name: "EH nHanced Query Builder" });
const preview = () => within(dialog()).getByLabelText("The query");
const press = (name: string) =>
  fireEvent.click(within(dialog()).getByRole("button", { name }));
/** A section of the builder, by its title. */
const part = (title: string) => within(dialog()).getByRole("group", { name: title });
/** What the artist field offers. */
const offered = async () =>
  within(await within(dialog()).findByRole("listbox"))
    .getAllByRole("option")
    .map((option) => option.textContent);

/** The search page with `query`, the tool started, and the builder open. */
async function openBuilder(query = "") {
  history.replaceState(null, "", "/");
  showPage(searchPage({ query }));
  await start();
  fireEvent.click(screen.getByRole("button", { name: "Query Builder" }));
  return dialog();
}

/** The names of a column's rows, in their order. */
const column = (title: string) =>
  [
    ...within(dialog())
      .getByRole("group", { name: title })
      .querySelectorAll(".nexh-tag-label"),
  ].map((label) => label.textContent);

beforeEach(async () => {
  await settings.setSome(LISTS);
});

describe("the query builder", () => {
  it("reads the search, and builds it from the lists", async () => {
    await openBuilder("a:someone -female:glasses word");

    expect(within(dialog()).getByRole("combobox", { name: "Artist" })).toHaveValue(
      "someone",
    );
    expect(preview()).toHaveTextContent('a:"someone"$ -f:"glasses"$ word');

    press("Include f:stockings");
    press("Optional o:full color");
    press("Exclude l:rewrite");
    press("Exclude m:muscle");

    expect(preview()).toHaveTextContent(
      'a:"someone"$ f:"stockings"$ -f:"glasses"$ -m:"muscle"$ ~o:"full color"$ -l:"rewrite"$ word',
    );
    expect(
      within(dialog()).getByRole("button", { name: "Include f:stockings" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("takes a tag out with its button pressed again, and a section's tags with clear", async () => {
    await openBuilder("f:stockings m:muscle o:artbook");

    press("Include f:stockings");
    expect(preview()).toHaveTextContent('m:"muscle"$ o:"artbook"$');

    fireEvent.click(within(part("Content")).getByRole("button", { name: "clear" }));
    expect(preview()).toHaveTextContent('o:"artbook"$');
  });

  it("writes the query into the search field on Apply, and leaves it on Cancel", async () => {
    await openBuilder("female:stockings");
    press("Include l:korean");
    press("Cancel");
    expect(field()).toHaveValue("female:stockings");

    fireEvent.click(screen.getByRole("button", { name: "Query Builder" }));
    press("Include l:korean");
    press("Apply");

    expect(field()).toHaveValue('f:"stockings"$ l:"korean"$');
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("searches on Apply & Search, which counts the search", async () => {
    const searched = vi.fn((event: Event) => event.preventDefault());
    await openBuilder();
    field().form?.addEventListener("submit", searched);

    press("Include f:stockings");
    press("Apply & Search");

    expect(searched).toHaveBeenCalledOnce();
    await vi.waitFor(async () =>
      expect(await settings.get("counts")).toEqual({ "f:stockings": 1 }),
    );
  });

  it("counts against the site's limits, in a warning's colour past them", async () => {
    await openBuilder();

    for (const tag of ["f:stockings", "f:glasses", "m:muscle", "x:group", "p:touhou"])
      press(`Include ${tag}`);
    const inclusions = within(dialog()).getByText("inclusions 5/5");
    expect(inclusions).not.toHaveClass("warn");

    press("Include o:artbook");
    expect(within(dialog()).getByText("inclusions 6/5")).toHaveClass("warn");
    expect(within(dialog()).getByText(/^\d+\/200 chars$/)).not.toHaveClass("warn");
    expect(within(dialog()).getByText("exclusions 0/10")).toBeInTheDocument();
  });

  it("puts the content tags in the script's columns, the chosen first, then by score", async () => {
    await settings.set("counts", { "f:glasses": 3, "x:group": 1 });
    await openBuilder("~f:stockings tag:rimjob");

    expect(column("Female")).toEqual(["stockings", "glasses"]);
    expect(column("Mixed & all")).toEqual(["tag:rimjob", "x:group"]);
    expect(column("Male")).toEqual(["muscle"]);
    expect(column("Parody & character")).toEqual(["p:touhou"]);
  });

  it("sorts by name alone where the options say so", async () => {
    await settings.setSome({
      counts: { "f:stockings": 9 },
      options: { scoreSorting: false },
    });
    await openBuilder();

    expect(column("Female")).toEqual(["glasses", "stockings"]);
  });

  it("adds typed tags to the query, each in the mode its sign gives it", async () => {
    await openBuilder();
    const typed = within(dialog()).getByRole("textbox", {
      name: "Add: f:stockings, tag:rimjob, ...",
    });

    fireEvent.change(typed, { target: { value: "-f:Socks, ~tag:sweat" } });
    fireEvent.keyDown(typed, { key: "Enter" });

    expect(preview()).toHaveTextContent('~tag:"sweat"$ -f:"Socks"$');
    expect(typed).toHaveValue("");
  });

  it("refuses typed tags where one does not belong, and says why", async () => {
    await openBuilder();
    const typed = within(dialog()).getByRole("textbox", {
      name: "Add: korean, rewrite, ...",
    });

    fireEvent.change(typed, { target: { value: "japanese, f:stockings" } });
    fireEvent.click(within(part("Language")).getByRole("button", { name: "Add" }));

    expect(typed).toHaveAttribute("aria-invalid", "true");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Expected a language tag like korean or l:korean.",
    );
    expect(preview()).toHaveTextContent("(empty)");
  });

  it("saves a tag of the query to its list", async () => {
    await openBuilder("l:japanese");

    fireEvent.click(within(dialog()).getByTitle("Save l:japanese to your list"));

    await vi.waitFor(async () =>
      expect(await settings.get("languages")).toEqual([
        "korean",
        "rewrite",
        "japanese",
      ]),
    );
    await vi.waitFor(() =>
      expect(within(dialog()).queryByTitle("Save l:japanese to your list")).toBeNull(),
    );
  });

  it("keeps an artist the list lacks, and saves it to the list", async () => {
    await openBuilder("a:stranger");

    expect(
      within(dialog()).getByRole("combobox", { name: "Artist" }),
    ).toHaveDisplayValue("(keep unlisted: stranger)");
    press('Save "stranger" to artist list');

    await vi.waitFor(async () =>
      expect(await settings.get("artists")).toEqual([
        "someone",
        "Another One",
        "stranger",
      ]),
    );
    expect(within(dialog()).getByRole("combobox", { name: "Artist" })).toHaveValue(
      "stranger",
    );
  });

  it("shows a change of the lists made elsewhere while it is open", async () => {
    await openBuilder();

    await settings.set("formats", [...LISTS.formats, "webtoon"]);

    expect(
      await within(dialog()).findByRole("button", { name: "Include o:webtoon" }),
    ).toBeInTheDocument();
  });
});

describe("the artist field", () => {
  it("offers the list's artists first, then the site's, in the site's order", async () => {
    const sent = vi
      .spyOn(promised.runtime, "sendMessage")
      .mockResolvedValue(["Someone Else", "someone", "some other"]);
    await openBuilder();
    const free = within(dialog()).getByRole("combobox", { name: "Other artist…" });

    fireEvent.change(free, { target: { value: "some" } });
    fireEvent.input(free);

    expect(await offered()).toEqual(["someone saved", "Someone Else", "some other"]);
    expect(sent).toHaveBeenCalledWith({
      tool: "eh-nhanced",
      ask: "suggest",
      text: "some",
    });

    fireEvent.keyDown(free, { key: "ArrowDown" });
    fireEvent.keyDown(free, { key: "ArrowDown" });
    fireEvent.keyDown(free, { key: "Enter" });

    expect(preview()).toHaveTextContent('a:"Someone Else"$');
    expect(free).toHaveValue("");
  });

  it("offers the list alone where the site does not answer", async () => {
    vi.spyOn(promised.runtime, "sendMessage").mockRejectedValue(new Error("offline"));
    await openBuilder();
    const free = within(dialog()).getByRole("combobox", { name: "Other artist…" });

    fireEvent.change(free, { target: { value: "one" } });
    fireEvent.input(free);

    expect(await offered()).toEqual(["Another One saved", "someone saved"]);
  });

  it("asks nothing for less than two characters, and takes what is typed on Enter", async () => {
    const sent = vi.spyOn(promised.runtime, "sendMessage").mockResolvedValue([]);
    await openBuilder();
    const free = within(dialog()).getByRole("combobox", { name: "Other artist…" });

    fireEvent.change(free, { target: { value: "s" } });
    fireEvent.input(free);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(sent).not.toHaveBeenCalledWith(expect.objectContaining({ ask: "suggest" }));

    fireEvent.change(free, { target: { value: "artist:new one" } });
    fireEvent.keyDown(free, { key: "Enter" });
    expect(preview()).toHaveTextContent('a:"new one"$');
  });

  it("closes its list on Escape, and leaves the dialog open", async () => {
    vi.spyOn(promised.runtime, "sendMessage").mockResolvedValue(["someone"]);
    await openBuilder();
    const free = within(dialog()).getByRole("combobox", { name: "Other artist…" });
    fireEvent.change(free, { target: { value: "some" } });
    fireEvent.input(free);
    await offered();

    fireEvent.keyDown(free, { key: "Escape" });

    expect(within(dialog()).queryByRole("listbox")).not.toBeInTheDocument();
    expect(free).toHaveAttribute("aria-expanded", "false");
    expect(dialog()).toBeInTheDocument();
  });
});
