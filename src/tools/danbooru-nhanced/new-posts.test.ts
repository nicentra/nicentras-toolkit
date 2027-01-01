import { describe, expect, it } from "vitest";
import { browser } from "wxt/browser";
import {
  BURST,
  getNewPosts,
  GOOD_FOR,
  isGood,
  type NewPosts,
  newestTags,
  pauseBefore,
  plainSearch,
  readNewPosts,
  setNewPosts,
  sinceTags,
} from "./new-posts";
import * as settings from "./settings";

/** What Danbooru is asked to count for `query` after post 100; null where it can not be, "" where none can come. */
function since(query: string, newest = 100) {
  const search = plainSearch(query);
  return search && (sinceTags(search, newest) ?? "");
}
/** What Danbooru is asked for the newest post of `query` by. */
function newest(query: string) {
  const search = plainSearch(query);
  return search && newestTags(search);
}

describe("how a search is asked for", () => {
  it.each([
    ["red_scarf", "red_scarf", "red_scarf id:>100"],
    ["order:score rating:g a", "rating:g a", "rating:g a id:>100"],
    ["ORDER:random a", "a", "a id:>100"],
    ["random:20 a", "a", "a id:>100"],
    // How many a page lists says nothing of how many there are.
    ["a limit:5", "a", "a id:>100"],
    ["ordfav:someone a", "fav:someone a", "fav:someone a id:>100"],
    ["ordpool:sky", "pool:sky", "pool:sky id:>100"],
    // Every post.
    ["", "", "id:>100"],
    ["order:rank", "", "id:>100"],
    // No metatag of Danbooru's: a tag like any other.
    ["page:2 a", "page:2 a", "page:2 a id:>100"],
    ["harbor_(place)", "harbor_(place)", "harbor_(place) id:>100"],
    // `or` holds looser than what stands side by side.
    ["a or b c", "a or b c", "(a or b c) id:>100"],
    ["(a or b) c", "(a or b) c", "(a or b) c id:>100"],
  ])("asks for %j without its order", (query, newestBy, sinceBy) => {
    expect(newest(query)).toBe(newestBy);
    expect(since(query)).toBe(sinceBy);
  });

  it.each([
    ["id:>50 a", "a id:>100"],
    ["id:>150 a", "a id:>150"],
    ["id:>=150 a", "a id:>149"],
    ["id:150.. a", "a id:>149"],
    ["id:<200 a", "a id:101..199"],
    ["id:..200", "id:101..200"],
    ["id:<=100 a", ""],
    ["id:50..200 a", "a id:101..200"],
    ["id:50...200 a", "a id:101..199"],
    ["id:90,100,101,120 order:custom", "id:101,120"],
    ["id:90,91", ""],
  ])("narrows the id: of %j, as Danbooru takes one", (query, asked) => {
    expect(since(query)).toBe(asked);
  });

  it("keeps a search's own id: in asking for its newest post", () => {
    expect(newest("order:score id:50..200 a")).toBe("a id:50..200");
  });

  it.each([
    "-id:5 a",
    "id:>5 id:<9",
    "a or id:5",
    "(a id:5) b",
    "a or b id:>5",
    "(a order:score) b",
    "a or order:score",
    "(a limit:3)",
    "id:newest",
    "ordvote:someone",
  ])("does not ask for %j, where an id: of ours may mean something else", (query) => {
    expect(plainSearch(query)).toBeNull();
  });
});

describe("how fast Danbooru is asked", () => {
  it("is a burst of a few, then one a second, whatever is waited for", () => {
    const asked: number[] = [];
    let now = 1_000_000;
    for (let n = 0; n < 50; n += 1) {
      now += pauseBefore(asked, now);
      asked.push(now);
      now += 150;
    }
    // Danbooru lets ten through at once, and one a second from then on.
    for (const from of asked)
      for (const seconds of [1, 5, 20])
        expect(
          asked.filter((at) => at >= from && at < from + seconds * 1000).length,
        ).toBeLessThanOrEqual(BURST + seconds);
    expect(asked[BURST - 1]).toBe(1_000_000 + (BURST - 1) * 150);
    expect(now - 1_000_000).toBeLessThan(50_000);
  });

  it("is not held up by a moment to come, as after the clock was set back", () => {
    expect(
      pauseBefore(
        Array.from({ length: 20 }, () => 9_000),
        1_000,
      ),
    ).toBe(0);
  });
});

const ENTRY: NewPosts = { newest: 100, opened: true, count: 3, at: 1_000 };

describe("what is kept of a search", () => {
  it.each([
    ["nothing", undefined],
    ["a list", []],
    ["no newest post", { opened: true, count: 3, at: 1 }],
    ["a number below none", { ...ENTRY, count: -1 }],
    ["a number that is text", { ...ENTRY, count: "3" }],
    ["no moment", { ...ENTRY, at: null }],
    ["a number since no post", { ...ENTRY, newest: null }],
    ["neither opened nor not", { ...ENTRY, opened: "yes" }],
  ])("is none where it is %s", (_, value) => {
    expect(readNewPosts(value)).toBeNull();
  });

  it("is read as it was kept, without a field too many", () => {
    expect(readNewPosts({ ...ENTRY, more: 1 })).toEqual(ENTRY);
    const unknown = { newest: null, opened: true, count: null, at: 0 };
    expect(readNewPosts(unknown)).toEqual(unknown);
  });

  it("is good for ten minutes, and never from a moment to come", () => {
    expect(isGood(ENTRY, 1_000 + GOOD_FOR - 1)).toBe(true);
    expect(isGood(ENTRY, 1_000 + GOOD_FOR)).toBe(false);
    expect(isGood(ENTRY, 999)).toBe(false);
    expect(isGood(undefined, 1_000)).toBe(false);
  });

  it("goes with its saved search, wherever that is taken out or changed", async () => {
    const searches = [
      { name: "Scarves", query: "a rating:g" },
      // Kept under the form the account's page gives it, which the options page can not tell.
      { name: "Mine", query: "rating:g b fav:Some_One" },
      { name: "", query: "c" },
      { name: "", query: "d" },
    ];
    await settings.set("savedSearches", searches);
    const queries = ["rating:g a", "fav:some_one rating:g b", "c", "d"];
    for (const query of queries) await setNewPosts(query, ENTRY);

    // Renamed, moved, taken out, and its query changed.
    await settings.setSome({
      savedSearches: [
        { name: "Mine", query: "rating:g b fav:Some_One" },
        { name: "Red", query: "rating:g a" },
        { name: "", query: "d e" },
      ],
    });

    expect([...(await getNewPosts(queries)).keys()]).toEqual(queries.slice(0, 2));
    expect(Object.keys(await browser.storage.local.get(null)).toSorted()).toEqual([
      "danbooruNhanced.new.fav:some_one rating:g b",
      "danbooruNhanced.new.rating:g a",
      "danbooruNhanced.savedSearches",
    ]);
  });
});
