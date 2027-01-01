import { beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";
import { FRESH, HOLD } from "@/server/asked";
import { promised } from "../../test/browser";
import { quiet } from "../../test/clock";
import { FIRST, GALLERY, UPDATED, WITHOUT } from "../../test/e-hentai";
import { fakeLanraragi } from "../../test/fake-lanraragi";
import { archive, archiveId } from "../../test/lanraragi";
import type { Named } from "./gdata";
import { ASKED, keepLanraragi, LIBRARY, VERSIONS } from "./library";
import {
  askLibrary,
  askLibraryNow,
  IN_A_ROW,
  knownGalleries,
  lookAgain,
  openArchive,
  PAUSE,
  tellVersions,
} from "./library-asking";

const HOME = "http://library.example:3000";
const KEY = "a made up key";

const named = ({ gid, token }: { gid: number; token: string }): Named => ({
  gid: String(gid),
  token,
});

/** Another hour for each test: what was asked last lasts as long as the script does. */
let hour = 1_800_000_000_000;

beforeEach(async () => {
  hour += 3_600_000;
  vi.useFakeTimers({
    now: hour,
    toFake: ["Date", "setTimeout", "clearTimeout"],
  });
  vi.spyOn(promised.permissions, "contains").mockResolvedValue(true);
  await keepLanraragi({ url: HOME, apiKey: KEY });
  return () => vi.useRealTimers();
});

/** Archives of the galleries `from` to `to`, each told by its tag. */
const library = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, at) =>
    archive(from + at, { tags: `source:e-hentai.org/g/${from + at}/0a1b2c3d4e` }),
  );

describe("LANraragi asked for the library", () => {
  it("has each archive's gallery kept, and nothing else of it", async () => {
    fakeLanraragi(HOME, { apiKey: KEY });

    expect(await askLibrary()).toEqual({
      connected: true,
      words:
        "Connected to LANraragi: it has 4 archives, and the gallery of 2 can be told.",
    });

    expect(await browser.storage.local.get("ehNhanced.library")).toEqual({
      "ehNhanced.library": {
        at: hour,
        total: 4,
        told: 2,
        archives: [
          { ...named(GALLERY), id: archiveId(1) },
          { ...named(FIRST), id: archiveId(2) },
        ],
      },
    });
    expect(await ASKED.get()).toEqual({ at: hour, failed: null });
  });

  it("counts an archive of two galleries once, and knows both", async () => {
    fakeLanraragi(HOME, {
      archives: [
        archive(1, {
          tags: "source:e-hentai.org/g/5/0a1b2c3d4e, source:e-hentai.org/g/6/0a1b2c3d4e",
        }),
      ],
    });

    await askLibrary();

    expect(await LIBRARY.get()).toMatchObject({
      told: 1,
      archives: [{ gid: "5" }, { gid: "6" }],
    });
  });

  it("says what stood in the way, keeps it, and leaves what was known", async () => {
    fakeLanraragi(HOME, { apiKey: KEY });
    await askLibrary();
    fakeLanraragi(HOME, { apiKey: "another made up key" });

    expect(await askLibrary()).toEqual({
      connected: false,
      words: "LANraragi refused the API key.",
    });

    expect((await ASKED.get())?.failed).toBe("LANraragi refused the API key.");
    expect((await LIBRARY.get())?.total).toBe(4);
  });

  it("is not asked without an address, or without Firefox's leave for it", async () => {
    const { requests } = fakeLanraragi(HOME);
    vi.spyOn(promised.permissions, "contains").mockResolvedValue(false);

    expect((await askLibrary()).words).toMatch(/^The extension may not reach/);
    await lookAgain([named(GALLERY)]);
    await keepLanraragi({ url: "" });
    expect((await askLibrary()).words).toBe("Give LANraragi's address first.");
    await lookAgain([named(GALLERY)]);

    expect(requests).toEqual([]);
    expect(await ASKED.get()).toBeNull();
  });

  it("is asked once for two that ask at once", async () => {
    const { arrived } = fakeLanraragi(HOME, { apiKey: KEY });

    await Promise.all([askLibrary(), askLibrary()]);

    expect(arrived).toHaveLength(1);
  });

  it("leaves nothing where the address was taken away before it answered", async () => {
    const lanraragi = fakeLanraragi(HOME, { apiKey: KEY });
    const answer = vi.spyOn(lanraragi, "answer");
    let taken: Promise<void> | undefined;
    vi.stubGlobal("fetch", async () => {
      taken = keepLanraragi({ url: "" });
      await taken;
      return new Response(JSON.stringify(lanraragi.archives));
    });

    expect((await askLibrary()).connected).toBe(false);

    expect(answer).not.toHaveBeenCalled();
    expect(await LIBRARY.get()).toBeNull();
    expect(await ASKED.get()).toBeNull();
  });
});

describe("a page of the site opened", () => {
  it("has LANraragi asked where its last answer is a quarter of an hour old", async () => {
    const { arrived } = fakeLanraragi(HOME, { apiKey: KEY });
    await lookAgain([]);
    expect(arrived).toHaveLength(1);

    vi.setSystemTime(hour + FRESH - 1);
    await lookAgain([]);
    expect(arrived).toHaveLength(1);

    vi.setSystemTime(hour + FRESH);
    await lookAgain([]);
    expect(arrived).toHaveLength(2);
  });

  it("has one that did not answer left alone for five minutes, also where it is known already", async () => {
    fakeLanraragi(HOME, { apiKey: KEY });
    await lookAgain([]);
    const { arrived } = fakeLanraragi(HOME, { apiKey: "another made up key" });
    vi.setSystemTime(hour + FRESH);
    await lookAgain([]);
    expect(arrived).toHaveLength(1);

    vi.setSystemTime(hour + FRESH + HOLD - 1);
    await lookAgain([]);
    expect(arrived).toHaveLength(1);

    vi.setSystemTime(hour + FRESH + HOLD);
    await lookAgain([]);
    expect(arrived).toHaveLength(2);
  });

  it("has the versions asked for, its own galleries' first, and then knows them", async () => {
    const { asked, requests } = fakeLanraragi(HOME, { apiKey: KEY });
    const page = [named(GALLERY), named(UPDATED), named(WITHOUT)];

    await lookAgain(page);

    // The one that is in the library is asked for as the library's.
    expect(asked).toEqual([
      [UPDATED, WITHOUT, GALLERY, FIRST].map(({ gid, token }) => [gid, token]),
    ]);
    expect(requests.at(-1)?.init.credentials).toBe("omit");
    expect(new Headers(requests.at(-1)?.init.headers).has("Authorization")).toBe(false);
    expect(await knownGalleries(page)).toEqual([
      { gid: String(GALLERY.gid), mark: "have" },
      { gid: String(UPDATED.gid), mark: "newer", posted: Date.UTC(2026, 7, 2, 9, 12) },
    ]);
  });

  it("has each gallery's version asked for once", async () => {
    const { asked } = fakeLanraragi(HOME, { apiKey: KEY });
    await lookAgain([named(UPDATED)]);

    // LANraragi is asked again meanwhile, and what the site said stays.
    vi.setSystemTime(hour + FRESH);
    await lookAgain([named(UPDATED)]);

    expect(asked).toHaveLength(1);
  });

  it("knows a listed gallery's version once it is in the library too", async () => {
    const first = fakeLanraragi(HOME, { apiKey: KEY });
    await lookAgain([named(UPDATED)]);
    expect(first.asked).toHaveLength(1);
    const { asked } = fakeLanraragi(HOME, {
      archives: [
        archive(9, { tags: `source:e-hentai.org/g/${UPDATED.gid}/${UPDATED.token}` }),
      ],
    });

    await askLibraryNow();
    await tellVersions([]);

    expect(asked).toEqual([]);
    expect((await LIBRARY.get())?.archives).toEqual([
      expect.objectContaining({ gid: String(UPDATED.gid), first: String(FIRST.gid) }),
    ]);
  });
});

describe("the site's API asked for versions", () => {
  const sizes = (asked: unknown[][]) => asked.map((galleries) => galleries.length);

  it("is asked for 25 at a time, one request after the other, with a pause after a few", async () => {
    let under = 0;
    const { asked } = fakeLanraragi(
      HOME,
      { archives: library(1, 130) },
      async (gidlist) => {
        expect(++under).toBe(1);
        await Promise.resolve();
        under--;
        return new Response(
          JSON.stringify({
            gmetadata: gidlist.map(([gid, token]) => ({
              gid,
              token,
              posted: "1785661920",
            })),
          }),
        );
      },
    );
    await askLibrary();

    const told = tellVersions([]);
    await quiet();
    expect(asked).toHaveLength(IN_A_ROW);
    await vi.advanceTimersByTimeAsync(PAUSE - 1);
    expect(asked).toHaveLength(IN_A_ROW);
    await vi.advanceTimersByTimeAsync(1);
    await told;

    expect(sizes(asked)).toEqual([25, 25, 25, 25, 25, 5]);
    expect(
      (await LIBRARY.get())?.archives.every(({ gid, first }) => first === gid),
    ).toBe(true);
  });

  it("is left alone for five minutes where it did not answer", async () => {
    let fails = true;
    const { asked } = fakeLanraragi(HOME, { archives: library(1, 3) }, (gidlist) =>
      fails
        ? new Response("Your IP address has been temporarily banned")
        : new Response(
            JSON.stringify({ gmetadata: gidlist.map(([gid]) => ({ gid })) }),
          ),
    );
    await lookAgain([]);
    expect(asked).toHaveLength(1);
    fails = false;

    vi.setSystemTime(hour + HOLD - 1);
    await lookAgain([]);
    expect(asked).toHaveLength(1);

    vi.setSystemTime(hour + HOLD);
    await lookAgain([]);
    expect(asked).toHaveLength(2);
  });

  it("is not asked again for a gallery it can't tell, which then is newer than none", async () => {
    const { asked } = fakeLanraragi(
      HOME,
      { apiKey: KEY },
      () =>
        new Response(
          JSON.stringify({
            gmetadata: [
              { gid: UPDATED.gid, error: "Key missing, or incorrect key provided." },
            ],
          }),
        ),
    );

    await lookAgain([named(UPDATED)]);
    await lookAgain([named(UPDATED)]);

    expect(asked).toHaveLength(1);
    expect(await knownGalleries([named(UPDATED)])).toEqual([]);
  });

  it("is asked for the galleries of a page that was opened meanwhile too", async () => {
    const { asked } = fakeLanraragi(HOME, { apiKey: KEY });
    await askLibrary();

    await Promise.all([tellVersions([named(UPDATED)]), tellVersions([named(WITHOUT)])]);

    expect(asked.flat()).toHaveLength(4);
    expect(await VERSIONS.count()).toBe(2);
  });

  it("is asked nothing more, and nothing stays, where the address is taken away", async () => {
    const { asked } = fakeLanraragi(HOME, { archives: library(1, 60) }, async () => {
      await keepLanraragi({ url: "" });
      return new Response(JSON.stringify({ gmetadata: [] }));
    });
    await askLibrary();

    await tellVersions([named(UPDATED)]);

    expect(asked).toHaveLength(1);
    expect(await LIBRARY.get()).toBeNull();
    expect(await VERSIONS.count()).toBe(0);
  });
});

describe("an archive opened", () => {
  it("is opened in LANraragi, in a tab beside the one that asked", async () => {
    fakeLanraragi(HOME, { apiKey: KEY });
    await askLibrary();
    const create = vi.spyOn(promised.tabs, "create");

    expect(
      await openArchive(String(GALLERY.gid), {
        windowId: 3,
        index: 4,
      } as Parameters<typeof openArchive>[1]),
    ).toBeNull();

    expect(create).toHaveBeenCalledWith({
      url: `${HOME}/reader?id=${archiveId(1)}`,
      windowId: 3,
      index: 5,
    });
  });

  it("is not where the library does not have it any more, which is said", async () => {
    const create = vi.spyOn(promised.tabs, "create");

    expect(await openArchive("42", undefined)).toBe(
      "This gallery is not in your library any more.",
    );
    expect(create).not.toHaveBeenCalled();
  });
});
