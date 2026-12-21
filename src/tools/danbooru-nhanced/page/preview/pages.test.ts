import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { postsPage, showDanbooru } from "../../../../test/danbooru";
import type { Ask } from "./api";
import {
  COUNT_CACHE_MS,
  countKey,
  createPagination,
  currentPage,
  handOff,
  keptCount,
  PAGE_TURN_KEY,
  PAGE_TURN_MS,
  pageLink,
  takeHandOff,
} from "./pages";

const HERE = `${location.origin}/posts?page=2&tags=red_scarf`;

beforeEach(() => {
  sessionStorage.clear();
});

describe("the paginator", () => {
  it("links to the next page only where there is one, and says which page this is", () => {
    showDanbooru(postsPage({ tags: "red_scarf", page: 1 }));
    expect(pageLink(1)).toBe(`${location.origin}/posts?page=2&tags=red_scarf`);
    expect(pageLink(-1)).toBeNull();
    expect(currentPage()).toBe(1);

    showDanbooru(postsPage({ tags: "red_scarf", page: 2 }));
    expect(pageLink(1)).toBeNull();
    expect(pageLink(-1)).toBe(`${location.origin}/posts?page=1&tags=red_scarf`);
    expect(currentPage()).toBe(2);
  });
});

describe("handing the preview over to the next page", () => {
  it("opens it there at the post it says, once", () => {
    handOff(HERE, "last", 1_000);

    expect(takeHandOff(HERE, 2_000)).toBe("last");
    expect(takeHandOff(HERE, 2_000)).toBeNull();
  });

  it("is passed over once it is older than a minute", () => {
    handOff(HERE, "first", 1_000);

    expect(takeHandOff(HERE, 1_000 + PAGE_TURN_MS + 1)).toBeNull();
    expect(sessionStorage.getItem(PAGE_TURN_KEY)).toBeNull();
  });

  it("is for the page it names alone: its path and its page", () => {
    handOff(HERE, "first", 1_000);
    expect(
      takeHandOff(`${location.origin}/posts?page=3&tags=red_scarf`, 1_500),
    ).toBeNull();

    handOff(HERE, "first", 1_000);
    expect(takeHandOff(`${location.origin}/posts/1001?page=2`, 1_500)).toBeNull();

    // The search may be written otherwise on the page that answered.
    handOff(HERE, "first", 1_000);
    expect(takeHandOff(`${location.origin}/posts?tags=red_scarf+&page=2`, 1_500)).toBe(
      "first",
    );
  });

  it("takes nothing that is not a hand-over", () => {
    sessionStorage.setItem(PAGE_TURN_KEY, "{not json");
    expect(takeHandOff(HERE)).toBeNull();
    sessionStorage.setItem(
      PAGE_TURN_KEY,
      JSON.stringify({ url: HERE, at: "middle", time: 1 }),
    );
    expect(takeHandOff(HERE, 2)).toBeNull();
  });
});

describe("the count of a search's pages", () => {
  afterEach(() => {
    history.replaceState(null, "", "/");
  });

  const counted = (posts: number | null) =>
    vi.fn<Ask>(async () => ({ counts: { posts } }));

  it("is asked once, kept for ten minutes, and asked again after", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    history.replaceState(null, "", "/posts?tags=red_scarf");
    showDanbooru(postsPage({ tags: "red_scarf" }));
    const ask = counted(7);

    const first = createPagination({ ask });
    await first.loadTotal();
    await first.loadTotal();
    expect(first.total).toBe(3);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith("/counts/posts.json", {
      params: { tags: "red_scarf" },
    });

    // Another page of the same search, nine minutes on: what was kept.
    vi.advanceTimersByTime(9 * 60 * 1000);
    const again = createPagination({ ask });
    await again.loadTotal();
    expect(again.total).toBe(3);
    expect(ask).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(COUNT_CACHE_MS);
    const later = createPagination({ ask });
    await later.loadTotal();
    expect(ask).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("is kept by the search and how many a page lists", () => {
    sessionStorage.setItem(countKey(3, "a"), JSON.stringify({ pages: 4, time: 100 }));

    expect(keptCount(countKey(3, "a"), 200)).toBe(4);
    expect(keptCount(countKey(20, "a"), 200)).toBeNull();
    expect(keptCount(countKey(3, "b"), 200)).toBeNull();
  });

  it("is the page's number where it has no next page, without asking", async () => {
    history.replaceState(null, "", "/posts?page=2&tags=red_scarf");
    showDanbooru(postsPage({ tags: "red_scarf", page: 2 }));
    const ask = counted(100);

    const pagination = createPagination({ ask });
    await pagination.loadTotal();

    expect(pagination.total).toBe(2);
    expect(ask).not.toHaveBeenCalled();
  });

  it("is unknown where the site could not count, and is not kept", async () => {
    history.replaceState(null, "", "/posts?tags=red_scarf");
    showDanbooru(postsPage({ tags: "red_scarf" }));
    const ask = counted(null);

    const pagination = createPagination({ ask });
    await pagination.loadTotal();

    expect(pagination.total).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });
});
