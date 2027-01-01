import { describe, expect, it } from "vitest";
import { foundWords, readScriptValues } from "./script-values";

const SEARCHES = [
  { name: "Scarves", query: "red_scarf" },
  { name: "", query: "lighthouse rating:g" },
];

/** What is found in `data`, written as JSON. */
const found = (data: unknown) => {
  const read = readScriptValues(JSON.stringify(data));
  if (!("found" in read)) throw new Error(`Refused: ${read.refusal}`);
  return read.found;
};

describe("the user script's values, as Tampermonkey gives them", () => {
  it("reads the object of the script's values", () => {
    expect(
      found({ savedSearches: SEARCHES, tagButtons: false, hoverDelay: 400 }),
    ).toEqual({ searches: SEARCHES, settings: { tagButtons: false, hoverDelay: 400 } });
  });

  it("reads them where they are under data, as a backup has them", () => {
    expect(
      found({ ts: 1_766_000_000_000, data: { sound: true, savedSearches: [] } }),
    ).toEqual({ searches: [], settings: { sound: true } });
  });

  it("reads a value that is written as JSON", () => {
    expect(
      found({
        savedSearches: JSON.stringify(SEARCHES),
        loopVideos: "false",
        imageQuality: "original",
      }),
    ).toEqual({
      searches: SEARCHES,
      settings: { loopVideos: false, imageQuality: "original" },
    });
  });

  it("passes over a key that is not the script's, its own mark of a migration, and a value of the tool's own", () => {
    expect(
      found({ migrated: true, theme: "dark", showText: true, galleryMode: true }),
    ).toEqual({
      searches: null,
      settings: { galleryMode: true },
    });
  });

  it("reads every value through the script's rule for it", () => {
    expect(
      found({
        savedSearches: [{ name: "No query" }, { query: "kept" }, "text", null],
        toolbarItems: [{ id: "saved" }, { id: "gone", visible: false }],
        hoverDelay: 99_999,
        preloadRange: "many",
        imageQuality: "best",
        volume: 4,
        crossPage: "no",
        tagButtons: null,
      }),
    ).toEqual({
      searches: [{ name: "", query: "kept" }],
      settings: {
        toolbarItems: [
          { id: "saved", visible: true },
          { id: "order", visible: true },
          { id: "rating", visible: true },
          { id: "date", visible: true },
          { id: "favorites", visible: true },
          { id: "spacer", visible: true },
          { id: "preview", visible: true },
          { id: "sound", visible: true },
        ],
        hoverDelay: 10_000,
        preloadRange: 5,
        imageQuality: "auto",
        volume: 1,
        crossPage: true,
      },
    });
  });

  it("reads the script's own file of saved searches, given here by mistake", () => {
    expect(found(SEARCHES)).toEqual({ searches: SEARCHES, settings: {} });
  });

  it.each([
    ["what is not JSON", "savedSearches: []", "This is not JSON."],
    [
      "an object without the script's values",
      '{"ts": 1, "data": {"other": 1}}',
      "None",
    ],
    ["a list that is no file of saved searches", '[{"name": "x"}]', "None"],
    ["a value that is no object", '"text"', "None"],
  ])("refuses %s", (_, text, refusal) => {
    expect(readScriptValues(text)).toEqual({
      refusal: expect.stringContaining(refusal) as string,
    });
  });
});

describe("what was found, in words", () => {
  it("counts the saved searches and names the settings", () => {
    expect(
      foundWords({
        searches: SEARCHES.slice(0, 1),
        settings: { tagButtons: true, sound: false, volume: 0.5 },
      }),
    ).toBe(
      "1 saved search and the settings of the buttons beside the tags, the videos' sound, and the videos' volume",
    );
    expect(foundWords({ searches: SEARCHES, settings: {} })).toBe("2 saved searches");
    expect(foundWords({ searches: null, settings: {} })).toBe("nothing");
  });
});
