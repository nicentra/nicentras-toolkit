import { describe, expect, it } from "vitest";
import { archiveId } from "../../test/lanraragi";
import {
  type Archive,
  ASKED,
  keepLanraragi,
  knownOf,
  LIBRARY,
  type Library,
  readLibrary,
  VERSIONS,
} from "./library";
import { getLanraragi } from "./settings";

const TOKEN = "0a1b2c3d4e";

const archive = (gid: string, more: Partial<Archive> = {}): Archive => ({
  gid,
  token: TOKEN,
  id: archiveId(Number(gid)),
  ...more,
});
const libraryOf = (...archives: Archive[]): Library => ({
  at: 1_000,
  total: archives.length,
  told: archives.length,
  archives,
});
const firsts = (of: Record<string, string>) =>
  new Map(
    Object.entries(of).map(([gid, first]) => [gid, { first, posted: null }] as const),
  );

describe("what is known of a listed gallery", () => {
  it("is that it is in the library, whatever versions there are", () => {
    const library = libraryOf(archive("30", { first: "10" }), archive("10"));

    expect(knownOf(["30"], library, firsts({ "30": "10" }))).toEqual([
      { gid: "30", mark: "have" },
    ]);
  });

  it("is that it is newer, and when the library's newest version was posted", () => {
    const library = libraryOf(
      archive("10", { first: "10", posted: 1_000 }),
      archive("20", { first: "10", posted: 2_000 }),
      archive("15", { first: "15", posted: 9_000 }),
    );

    expect(knownOf(["30"], library, firsts({ "30": "10" }))).toEqual([
      { gid: "30", mark: "newer", posted: 2_000 },
    ]);
  });

  it("is told by the number as a number, not as text", () => {
    const library = libraryOf(archive("999999", { first: "999999" }));

    expect(knownOf(["1000000"], library, firsts({ "1000000": "999999" }))).toEqual([
      { gid: "1000000", mark: "newer", posted: null },
    ]);
  });

  it("is that it is newer where the library has the first version, not asked of yet", () => {
    expect(knownOf(["30"], libraryOf(archive("10")), firsts({ "30": "10" }))).toEqual([
      { gid: "30", mark: "newer", posted: null },
    ]);
  });

  it("is nothing of one older than the library's, of another gallery's, or not asked of", () => {
    const library = libraryOf(archive("20", { first: "10" }));

    expect(
      knownOf(
        ["10", "15", "30", "40"],
        library,
        firsts({ "10": "10", "15": "10", "30": "30" }),
      ),
    ).toEqual([]);
  });
});

describe("the library as it is kept", () => {
  it("is read by its rule, an archive of another form passed over", () => {
    const good = archive("10", { first: "10", posted: 5 });

    expect(
      readLibrary({
        at: 1,
        total: 9,
        told: 3,
        archives: [
          good,
          { ...good, gid: "x" },
          { ...good, token: "short" },
          { ...good, id: "../config" },
          { gid: "11", token: TOKEN, id: archiveId(11), first: 7, title: "A title" },
          null,
        ],
      }),
    ).toEqual({ at: 1, total: 9, told: 3, archives: [good, archive("11")] });
  });

  it.each([null, [], "x", {}, { at: 1, total: -1, told: 0, archives: [] }])(
    "is none where it is %j",
    (value) => expect(readLibrary(value)).toBeNull(),
  );
});

describe("LANraragi's settings changed", () => {
  const known = async () => {
    await LIBRARY.set(libraryOf(archive("10")));
    await ASKED.set({ at: 1, failed: null });
    await VERSIONS.set(new Map([["30", { first: "10", posted: null, at: 1 }]]));
  };
  const left = async () => [
    await LIBRARY.get(),
    await ASKED.get(),
    await VERSIONS.count(),
  ];

  it.each(["", "http://other.example:3000"])(
    "forget everything that was known where the address becomes %j",
    async (url) => {
      await keepLanraragi({
        url: "http://library.example:3000",
        apiKey: "a made up key",
      });
      await known();

      await keepLanraragi({ url });

      expect(await left()).toEqual([null, null, 0]);
      expect(await getLanraragi()).toEqual({ url, apiKey: "a made up key" });
    },
  );

  it("keep it where the address stays", async () => {
    await keepLanraragi({ url: "http://library.example:3000" });
    await known();

    await keepLanraragi({
      url: "http://library.example:3000",
      apiKey: "a made up key",
    });

    expect(await left()).toEqual([expect.anything(), expect.anything(), 1]);
  });
});
