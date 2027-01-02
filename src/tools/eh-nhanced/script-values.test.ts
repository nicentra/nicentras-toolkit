import { describe, expect, it } from "vitest";
import {
  exportFile,
  exportName,
  type Found,
  foundWords,
  imported,
  readScriptValues,
} from "./script-values";
import { DEFAULTS, type Settings, TRANSMISSION_DEFAULTS } from "./settings";

/** A made-up password, which nothing may show or write out. */
const PASSWORD = "a made up password";

/** What is found in `data`, written as JSON. */
const found = (data: unknown) => {
  const read = readScriptValues(JSON.stringify(data));
  if (!("found" in read)) throw new Error(`Refused: ${read.refusal}`);
  return read.found;
};

/** Why `text` was refused. */
const refusal = (text: string) => {
  const read = readScriptValues(text);
  if (!("refusal" in read)) throw new Error("Found something");
  return read.refusal;
};

/** As Tampermonkey's Storage tab shows them: each value as the JSON the script wrote. */
const TAMPERMONKEY = {
  nexh_artists: JSON.stringify(["Someone", "a:Another One", 7]),
  nexh_content_tags: JSON.stringify(["f:stockings", "tag:rimjob", "stockings"]),
  nexh_formats: JSON.stringify(["artbook"]),
  nexh_languages: JSON.stringify(["korean", "l:Korean"]),
  nexh_tag_counts: JSON.stringify({ "f:stockings": 4, "L:korean": 2, nonsense: 9 }),
  nexh_options: JSON.stringify({ scoreSorting: false }),
  nexh_transmission: JSON.stringify({
    url: "http://127.0.0.1:9091/transmission/rpc",
    username: "someone",
    password: PASSWORD,
    downloadDir: "/downloads",
  }),
  nexh_seeded: JSON.stringify({ artists: ["a:someone"] }),
};

describe("the user script's values, as Tampermonkey gives them", () => {
  it("reads each value by the script's rule for it, the password with Transmission's settings", () => {
    expect(found(TAMPERMONKEY)).toEqual({
      lists: {
        artists: ["Someone", "Another One"],
        content: ["f:stockings", "tag:rimjob"],
        formats: ["artbook"],
        languages: ["korean"],
      },
      counts: { "f:stockings": 4, "l:korean": 2 },
      options: { scoreSorting: false },
      transmission: {
        url: "http://127.0.0.1:9091/transmission/rpc",
        username: "someone",
        password: PASSWORD,
        downloadDir: "/downloads",
      },
    } satisfies Found);
  });

  it("reads them where they are under data, as a backup has them", () => {
    expect(
      found({ ts: 1_766_000_000_000, data: { nexh_formats: '["webtoon"]' } }),
    ).toEqual({
      lists: { formats: ["webtoon"] },
      counts: null,
      options: null,
      transmission: null,
    });
  });

  it("reads a value that is not written as JSON as it is", () => {
    expect(
      found({ nexh_artists: ["Someone"], nexh_options: { scoreSorting: true } }),
    ).toMatchObject({
      lists: { artists: ["Someone"] },
      options: { scoreSorting: true },
    });
  });

  it("passes over what is not the script's: the mark of the built-in lists, an option of another type", () => {
    expect(
      found({
        nexh_seeded: TAMPERMONKEY.nexh_seeded,
        nexh_options: '{"scoreSorting": "no", "theme": "dark"}',
        other: "[]",
      }),
    ).toEqual({ lists: {}, counts: null, options: {}, transmission: null });
  });
});

describe("the script's own export", () => {
  const EXPORT = {
    version: 1,
    artists: ["Someone", 42],
    content: ["f:stockings", "o:artbook"],
    formats: [],
    counts: { "f:stockings": "3", "o:artbook": 0 },
    options: { scoreSorting: false },
    transmission: {
      url: "http://127.0.0.1:9091/transmission/rpc",
      username: "someone",
      downloadDir: "",
      password: PASSWORD,
    },
  };

  it("reads it as the script's import does: each entry of a list as text", () => {
    expect(found(EXPORT)).toEqual({
      lists: { artists: ["Someone", "42"], content: ["f:stockings"], formats: [] },
      counts: { "f:stockings": 3 },
      options: { scoreSorting: false },
      transmission: {
        url: "http://127.0.0.1:9091/transmission/rpc",
        username: "someone",
        downloadDir: "",
      },
    } satisfies Found);
  });

  it("takes no password from a file, which the script never writes into one", () => {
    expect(found(EXPORT).transmission).not.toHaveProperty("password");
  });
});

describe("what is refused", () => {
  it("refuses what is not JSON", () => {
    expect(refusal("nexh_artists: Someone")).toMatch(/^This is not JSON\./);
  });

  it.each([
    ["an array", "[]"],
    ["an object of nothing of the script's", '{"savedSearches": []}'],
    ["an export of nothing", '{"version": 1}'],
    ["values none of which the script would read", '{"nexh_artists": "{}"}'],
  ])("refuses %s", (_what, text) => {
    expect(refusal(text)).toBe("No lists, scores or settings of EH nHanced are in it.");
  });
});

describe("what was found, in words", () => {
  it("counts the lists and the scores, and names the options and Transmission's settings", () => {
    expect(foundWords(found(TAMPERMONKEY))).toBe(
      "2 artists, 2 content tags, 1 format, 1 language, 2 scores, the options, and the Transmission settings",
    );
  });

  it("says nothing of Transmission's settings but that they are there", () => {
    const words = foundWords(found(TAMPERMONKEY));
    for (const said of [PASSWORD, "someone", "127.0.0.1", "/downloads"])
      expect(words).not.toContain(said);
  });
});

describe("an import", () => {
  const KEPT: Settings = {
    ...DEFAULTS,
    artists: ["Kept Artist", "someone"],
    content: ["f:glasses"],
    counts: { "f:stockings": 9, "f:glasses": 2, "l:korean": 1 },
  };

  it("merges each list it has into the one kept, an entry kept once, and leaves the others", () => {
    const { values } = imported(KEPT, found(TAMPERMONKEY), "merge");
    expect(values.artists).toEqual(["Kept Artist", "someone", "Another One"]);
    expect(values.content).toEqual(["f:glasses", "f:stockings", "tag:rimjob"]);
    expect(imported(KEPT, found({ nexh_formats: "[]" }), "merge").values).toEqual({
      formats: [],
    });
  });

  it("merges the scores by the larger count of each tag", () => {
    expect(imported(KEPT, found(TAMPERMONKEY), "merge").values.counts).toEqual({
      "f:stockings": 9,
      "f:glasses": 2,
      "l:korean": 2,
    });
  });

  it("puts each list it has and its scores in the place of those kept, and keeps a list it lacks", () => {
    const { values } = imported(
      KEPT,
      found({ nexh_artists: '["Someone"]', nexh_tag_counts: '{"f:stockings": 1}' }),
      "replace",
    );
    expect(values).toEqual({ artists: ["Someone"], counts: { "f:stockings": 1 } });
  });

  it("puts its options over those kept, and hands Transmission's settings on as they are", () => {
    const { values, transmission } = imported(KEPT, found(TAMPERMONKEY), "replace");
    expect(values.options).toEqual({ scoreSorting: false });
    expect(transmission).toMatchObject({ password: PASSWORD, username: "someone" });
  });

  it("says what it did as the script does: how many entries each list gained", () => {
    expect(imported(KEPT, found(TAMPERMONKEY), "merge").said).toBe(
      "1 artist, 2 content tags, 1 format, 1 language, 2 scores, the options, and the Transmission settings",
    );
  });
});

describe("the script's file, written", () => {
  const kept: Settings = {
    artists: ["Someone"],
    content: ["f:stockings"],
    formats: ["artbook"],
    languages: [],
    counts: { "f:stockings": 3 },
    options: { scoreSorting: false },
    torrentApp: "qbittorrent",
  };
  const transmission = {
    ...TRANSMISSION_DEFAULTS,
    username: "someone",
    password: PASSWORD,
  };

  it("is the script's export, in its order, which its import reads back", () => {
    const file = exportFile(kept, transmission);
    // Which application is used is the tool's own, which the script never had.
    const { torrentApp: _, ...scripts } = kept;
    expect(JSON.parse(file)).toEqual({
      version: 1,
      ...scripts,
      transmission: {
        url: TRANSMISSION_DEFAULTS.url,
        username: "someone",
        downloadDir: "",
      },
    });
    expect(Object.keys(JSON.parse(file) as object)).toEqual([
      "version",
      "artists",
      "content",
      "formats",
      "languages",
      "counts",
      "options",
      "transmission",
    ]);
    expect(found(JSON.parse(file))).toMatchObject({ lists: { artists: ["Someone"] } });
  });

  it("never holds the password", () => {
    expect(exportFile(kept, transmission)).not.toContain(PASSWORD);
  });

  it("is named as the script's Download names it", () => {
    expect(exportName(new Date("2026-12-20T23:30:00Z"))).toBe(
      "nexh-settings-2026-12-20.json",
    );
  });
});
