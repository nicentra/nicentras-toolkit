import { describe, expect, it } from "vitest";
import {
  copyName,
  duplicated,
  edited,
  merged,
  nameSuggestions,
  readSearchFile,
  refusalOf,
  saveSearch,
  savedAs,
  searchFile,
} from "./saved-searches";

const LIST = [
  { name: "Cats", query: "two_cats" },
  { name: "", query: "lighthouse rating:g" },
  { name: "Scarves", query: "red_scarf" },
];

describe("saving a search from the bar", () => {
  it("adds it at the end, by its name", () => {
    expect(saveSearch(LIST, { name: " Harbor ", query: " harbor_(place) " })).toEqual({
      list: [...LIST, { name: "Harbor", query: "harbor_(place)" }],
      name: "Harbor",
      overwrote: false,
    });
  });

  it("names it by its query where it is given no name", () => {
    expect(
      saveSearch(LIST, { name: "  ", query: "two_cats rating:s" }).list.at(-1),
    ).toEqual({
      name: "two_cats rating:s",
      query: "two_cats rating:s",
    });
  });

  it("overwrites the query of the search of that name, in its place", () => {
    const saved = saveSearch(LIST, { name: "Cats", query: "two_cats rating:g" });
    expect(saved.overwrote).toBe(true);
    expect(saved.list).toEqual([
      { name: "Cats", query: "two_cats rating:g" },
      LIST[1],
      LIST[2],
    ]);
  });

  it("says which search a name would overwrite before it is saved", () => {
    expect(savedAs(LIST, { name: "", query: "Scarves" }).existing).toEqual(LIST[2]);
    expect(savedAs(LIST, { name: "cats", query: "x" }).existing).toBeUndefined();
  });

  it("saves nothing without a query", () => {
    expect(saveSearch(LIST, { name: "Empty", query: "  " }).list).toEqual(LIST);
  });

  it("offers the names that hold what is typed, but not the name typed", () => {
    const list = [
      ...LIST,
      { name: "cat ears", query: "cat_ears" },
      { name: "Cats", query: "x" },
    ];
    expect(nameSuggestions(list, "")).toEqual(["cat ears", "Cats", "Scarves"]);
    expect(nameSuggestions(list, "CAT")).toEqual(["cat ears", "Cats"]);
    expect(nameSuggestions(list, "Cats")).toEqual([]);
  });
});

describe("managing the saved searches", () => {
  it("refuses an empty query", () => {
    expect(refusalOf(LIST, 0, { name: "Cats", query: " " })).toBe(
      "The query can't be empty.",
    );
  });

  it("refuses a name another search has, but not its own or an empty one", () => {
    expect(refusalOf(LIST, 0, { name: " Scarves ", query: "x" })).toBe(
      "Another saved search has this name.",
    );
    expect(refusalOf(LIST, 2, { name: "Scarves", query: "x" })).toBeNull();
    expect(refusalOf(LIST, 0, { name: "", query: "x" })).toBeNull();
  });

  it("changes a search in its place, trimmed", () => {
    expect(edited(LIST, 1, { name: " Lighthouses ", query: " lighthouse " })).toEqual([
      LIST[0],
      { name: "Lighthouses", query: "lighthouse" },
      LIST[2],
    ]);
  });

  it("names a copy after the search, numbered from 2 while the name is taken", () => {
    expect(copyName(LIST, { name: "Cats", query: "two_cats" })).toBe("Cats - COPY");
    const copied = [
      ...LIST,
      { name: "Cats - COPY", query: "two_cats" },
      // A name is taken as it is kept, trimmed.
      { name: " Cats - COPY 2 ", query: "two_cats" },
      { name: "Cats - COPY 4", query: "two_cats" },
    ];
    expect(copyName(copied, { name: "Cats", query: "two_cats" })).toBe("Cats - COPY 3");
  });

  it("names the copy of a search without a name after its query", () => {
    expect(copyName(LIST, { name: "", query: "lighthouse rating:g" })).toBe(
      "lighthouse rating:g - COPY",
    );
  });

  it("puts the copy right below the search, with its query", () => {
    const copied = duplicated(LIST, 0);
    expect(copied).toEqual([
      LIST[0],
      { name: "Cats - COPY", query: "two_cats" },
      LIST[1],
      LIST[2],
    ]);
    expect(duplicated(copied, 0)[1]).toEqual({
      name: "Cats - COPY 2",
      query: "two_cats",
    });
    // The copy keeps the rules of the list: its name is used once.
    expect(refusalOf(copied, 1, { name: "Cats - COPY", query: "two_cats" })).toBeNull();
  });
});

describe("the script's file of saved searches", () => {
  it("writes the list as a JSON list of name and query", () => {
    expect(JSON.parse(searchFile(LIST))).toEqual(LIST);
  });

  it("reads a list of name and query, a name being optional", () => {
    expect(
      readSearchFile([{ name: "Cats", query: "two_cats" }, { query: "lighthouse" }]),
    ).toEqual([
      { name: "Cats", query: "two_cats" },
      { name: "", query: "lighthouse" },
    ]);
  });

  it.each([
    ["no list", { name: "Cats", query: "two_cats" }],
    ["an entry without a query", [{ name: "Cats" }]],
    ["a name that is no text", [{ name: 3, query: "two_cats" }]],
    ["an entry that is no object", ["two_cats"]],
  ])("refuses the whole file for %s", (_, data) => {
    expect(readSearchFile(data)).toBeNull();
  });

  it("merges an import: a name the list has takes the imported query, the rest is added", () => {
    expect(
      merged(LIST, [
        { name: "Cats", query: "two_cats rating:g" },
        { name: "", query: "lighthouse rating:g" },
        { name: "Harbor", query: "harbor_(place)" },
      ]),
    ).toEqual([
      { name: "Cats", query: "two_cats rating:g" },
      LIST[1],
      LIST[2],
      // An unnamed search is never matched by its name: it is added again.
      { name: "", query: "lighthouse rating:g" },
      { name: "Harbor", query: "harbor_(place)" },
    ]);
  });
});
