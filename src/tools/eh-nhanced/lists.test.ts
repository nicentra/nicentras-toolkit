import { describe, expect, it } from "vitest";
import {
  counted,
  entriesOf,
  listNamespaces,
  mergedScores,
  normalizeEntry,
  readList,
  readScores,
  refusalOf,
  resetIn,
  typedEntries,
  withAdded,
  without,
} from "./lists";
import { parseQuery } from "./query";

describe("an entry of a list", () => {
  it.each([
    ["artists", "someone", { ns: "a", value: "someone", stored: "someone" }],
    ["artists", 'artist:"Someone"$', { ns: "a", value: "Someone", stored: "Someone" }],
    ["artists", "-a:someone", { ns: "a", value: "someone", stored: "someone" }],
    [
      "formats",
      "~o:full color",
      { ns: "o", value: "full color", stored: "full color" },
    ],
    ["languages", " korean ", { ns: "l", value: "korean", stored: "korean" }],
    [
      "content",
      "female:stockings",
      { ns: "f", value: "stockings", stored: "f:stockings" },
    ],
    ["content", 'tag:"rimjob"$', { ns: "tag", value: "rimjob", stored: "tag:rimjob" }],
  ] as const)(
    "in %s, %s is read without its sign, quotes and $",
    (list, raw, entry) => {
      expect(normalizeEntry(list, raw)).toEqual({
        ...entry,
        key: `${entry.ns}:${entry.value.toLowerCase()}`,
      });
    },
  );

  it.each([
    ["artists", "", "nothing"],
    ["artists", "f:stockings", "another namespace"],
    ["formats", "l:korean", "another namespace"],
    ["artists", "some*", "a wildcard"],
    ["content", "stockings", "a content tag without its namespace"],
    ["content", "a:someone", "a namespace that is no content"],
    ["content", "uploader:me", "a qualifier that is none of the script's"],
  ] as const)("in %s, %s is refused: %s", (list, raw, _why) => {
    expect(normalizeEntry(list, raw)).toBeNull();
  });
});

describe("a list as it is kept", () => {
  it("keeps each entry that belongs there once, whatever its case, in its order", () => {
    expect(
      readList("content", [
        "f:stockings",
        42,
        "F:Stockings",
        "stockings",
        "x:group",
        "female:stockings",
        "m:muscle",
      ]),
    ).toEqual(["f:stockings", "x:group", "m:muscle"]);
  });

  it("is empty where what is kept is no list", () => {
    expect(readList("artists", { 0: "someone" })).toEqual([]);
    expect(readList("artists")).toEqual([]);
  });

  it("gives its entries", () => {
    expect(entriesOf("formats", ["artbook"])).toEqual([
      { ns: "o", value: "artbook", key: "o:artbook", stored: "artbook" },
    ]);
  });
});

describe("adding to a list", () => {
  it("adds what it lacks at its end, and says how many", () => {
    expect(
      withAdded("languages", ["korean"], ["l:Korean", "rewrite", "-rewrite", "f:x"]),
    ).toEqual({ list: ["korean", "rewrite"], added: 1 });
  });

  it("takes what is typed, separated by commas, only where all of it belongs", () => {
    expect(typedEntries("content", " f:stockings, ~m:muscle ,, ")).toEqual([
      "f:stockings",
      "~m:muscle",
    ]);
    expect(typedEntries("content", "f:stockings, muscle")).toBeNull();
    expect(typedEntries("content", " , ")).toEqual([]);
  });

  it("says why, in the script's words", () => {
    expect(refusalOf("artists")).toBe("Expected plain values or a:value.");
    expect(refusalOf("content")).toBe("Expected namespaced tags like f:stockings.");
  });
});

it("removes an entry by its key", () => {
  expect(without("artists", ["Someone", "other"], "a:someone")).toEqual(["other"]);
});

describe("the scores", () => {
  it("are read with a namespace, in lower case, and a count of one or more", () => {
    expect(
      readScores({
        "F:Stockings": "3",
        "f:stockings": 5,
        "l:korean": 2.7,
        nonamespace: 4,
        "o:artbook": 0,
        "x:group": "many",
      }),
    ).toEqual({ "f:stockings": 5, "l:korean": 2 });
    expect(readScores(["f:x"])).toEqual({});
    expect(readScores()).toEqual({});
  });

  it("count a search's content tags, formats and languages once each, not its artist", () => {
    expect(
      counted(
        { "f:stockings": 2 },
        parseQuery("a:someone f:stockings -female:stockings o:artbook ~l:korean word"),
      ),
    ).toEqual({ "f:stockings": 3, "o:artbook": 1, "l:korean": 1 });
  });

  it("are reset by a list's namespaces", () => {
    const scores = { "f:stockings": 2, "tag:rimjob": 1, "o:artbook": 4, "l:korean": 1 };

    expect(resetIn(scores, listNamespaces("content"))).toEqual({
      "o:artbook": 4,
      "l:korean": 1,
    });
    expect(resetIn(scores, listNamespaces("formats"))).toEqual({
      "f:stockings": 2,
      "tag:rimjob": 1,
      "l:korean": 1,
    });
  });

  it("are merged by the larger count of each tag", () => {
    expect(
      mergedScores(
        { "f:stockings": 5, "o:artbook": 1 },
        { "f:stockings": 2, "o:artbook": 3 },
      ),
    ).toEqual({ "f:stockings": 5, "o:artbook": 3 });
  });
});
