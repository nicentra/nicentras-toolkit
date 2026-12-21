import { describe, expect, it, vi } from "vitest";
import { DANBOORU_USER, postsPage, showDanbooru } from "../../../../test/danbooru";
import { danbooruApi } from "../../../../test/danbooru-api";
import { stubDanbooru } from "../../../../test/danbooru-fetch";
import type { User } from "../../query";
import { type Ask, api } from "./api";
import { POST_FIELDS } from "./post";
import { createPostStore } from "./post-store";

const OWNER: User = { id: "424242", name: DANBOORU_USER?.name ?? "", signedIn: true };
const NOBODY: User = { id: "", name: "", signedIn: false };

/** What was asked, as "METHOD path?query", decoded. */
const said = (asked: { method: string; url: URL }[]) =>
  asked.map(
    ({ method, url }) =>
      `${method} ${url.pathname}${decodeURIComponent(url.search.replace(/\+/g, " "))}`,
  );

describe("reading the posts", () => {
  it("asks for a batch of their ids, with the account's favourites and votes of them", async () => {
    showDanbooru(postsPage());
    const { asked } = stubDanbooru();
    const store = createPostStore({ user: OWNER });
    const changed = vi.fn();
    store.onChange = changed;

    await store.ensure([1001, 1002, 1003], 1);
    await vi.waitFor(() => expect(changed).toHaveBeenCalled());

    expect(said(asked)).toEqual([
      "GET /posts.json?tags=id:1002,1001,1003 fav:stand_in_owner&limit=3&only=id",
      "GET /post_votes.json?search[user_id]=424242&search[post_id]=1002,1001,1003&search[is_deleted]=false&limit=3&only=post_id,score",
      `GET /posts.json?tags=id:1002,1001,1003&limit=3&only=${POST_FIELDS}`,
    ]);
    expect([...store.posts.keys()].toSorted((a, b) => a - b)).toEqual([
      1001, 1002, 1003,
    ]);
  });

  it("asks nobody's favourites and votes where nobody is signed in", async () => {
    showDanbooru(postsPage({ user: null }));
    const { asked } = stubDanbooru({ api: danbooruApi({ user: null }) });

    await createPostStore({ user: NOBODY }).ensure([1001]);

    expect(said(asked)).toEqual([
      `GET /posts.json?tags=id:1001&limit=1&only=${POST_FIELDS}`,
    ]);
  });

  it("asks forty at a time, one batch after the other, and each post once", async () => {
    const batches: string[] = [];
    let answering = 0;
    let most = 0;
    const ask = vi.fn<Ask>(async (_path, options) => {
      const tags = String(options?.params?.tags);
      batches.push(tags);
      answering += 1;
      most = Math.max(most, answering);
      await new Promise((resolve) => setTimeout(resolve, 5));
      answering -= 1;
      return tags
        .slice("id:".length)
        .split(",")
        .map((id) => ({ id: Number(id) }));
    });
    const store = createPostStore({ user: NOBODY, ask });
    const ids = Array.from({ length: 45 }, (_, at) => at + 1);

    await Promise.all([store.ensure(ids, 0), store.ensure(ids.slice(0, 10), 0)]);

    expect(batches).toEqual([
      `id:${ids.slice(0, 40).join(",")}`,
      `id:${ids.slice(40).join(",")}`,
    ]);
    expect(most).toBe(1);
  });

  it("reads by itself a post the `id:` search hides, as it does a deleted one", async () => {
    showDanbooru(postsPage());
    const site = danbooruApi();
    const ask = vi.fn<Ask>(async (path, options) => {
      if (path === "/posts.json") return [];
      return api(path, options);
    });
    stubDanbooru({ api: site });
    const store = createPostStore({ user: NOBODY, ask });

    await store.ensure([1002]);

    expect(store.posts.get(1002)?.score).toBe(7);
    expect(ask).toHaveBeenLastCalledWith("/posts/1002.json", {
      params: { only: POST_FIELDS },
    });
  });

  it("asks again for a batch the site did not answer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let fail = true;
    const ask = vi.fn<Ask>(async () => {
      if (fail) throw new Error("offline");
      return [{ id: 1 }];
    });
    const store = createPostStore({ user: NOBODY, ask });

    await store.ensure([1]);
    fail = false;
    await store.ensure([1]);

    expect(store.posts.has(1)).toBe(true);
  });
});

describe("favouriting and voting", () => {
  async function opened(favorites: number[] = [], votes: [number, 1 | -1][] = []) {
    showDanbooru(postsPage());
    const site = stubDanbooru({ api: danbooruApi({ favorites, votes }) });
    const store = createPostStore({ user: OWNER });
    const changed = vi.fn();
    store.onChange = changed;
    await store.ensure([1001, 1002]);
    await vi.waitFor(() => expect(changed).toHaveBeenCalled());
    site.asked.length = 0;
    return { store, ...site, changed };
  }

  it("favourites at once, asks the site, and reads the post's counts again", async () => {
    const { store, api: site, asked } = await opened();

    const favourited = store.toggleFavorite(1001);
    expect(store.favorites.has(1001)).toBe(true);
    expect(store.posts.get(1001)?.fav_count).toBe(3);
    await favourited;

    expect(site.favorites.has(1001)).toBe(true);
    await vi.waitFor(() => expect(asked).toHaveLength(3));
    expect(said(asked)[0]).toBe("POST /favorites.json?post_id=1001");

    await store.toggleFavorite(1001);
    expect(site.favorites.has(1001)).toBe(false);
    expect(said(asked)).toContain("DELETE /favorites/1001.json");
    expect(store.favorites.has(1001)).toBe(false);
  });

  it("takes a favourite back where the site refused it", async () => {
    const { store } = await opened([1002]);
    stubDanbooru({ refuse: { match: () => true, status: 422, message: "Refused." } });

    await expect(store.toggleFavorite(1002)).rejects.toThrow("Refused.");

    expect(store.favorites.has(1002)).toBe(true);
    expect(store.posts.get(1002)?.fav_count).toBe(2);
  });

  it("votes up, takes the same vote back, and turns one vote into the other", async () => {
    const { store, api: site, asked } = await opened([], [[1002, -1]]);
    expect(store.votes.get(1002)).toBe(-1);

    await store.vote(1001, 1);
    expect(store.votes.get(1001)).toBe(1);
    expect(store.posts.get(1001)).toMatchObject({ score: 4, up_score: 4 });
    expect(site.votes.get(1001)).toBe(1);

    await store.vote(1001, 1);
    expect(store.votes.get(1001)).toBe(0);
    expect(store.posts.get(1001)).toMatchObject({ score: 3, up_score: 3 });
    expect(site.votes.has(1001)).toBe(false);

    await store.vote(1002, 1);
    expect(store.posts.get(1002)).toMatchObject({
      score: 9,
      up_score: 9,
      down_score: 0,
    });
    expect(said(asked)).toEqual([
      "POST /posts/1001/votes.json?score=1",
      "DELETE /posts/1001/votes.json",
      "POST /posts/1002/votes.json?score=1",
    ]);
  });

  it("keeps a vote made while a favourite's counts are read again", async () => {
    showDanbooru(postsPage());
    const { api: site } = stubDanbooru();
    // The vote reaches the site only once it has answered the reading again
    // that the favourite asked for, which knows nothing of the vote.
    const { promise: held, resolve: send } = Promise.withResolvers<undefined>();
    const ask = vi.fn<Ask>(async (path, options) => {
      if (path.endsWith("/votes.json")) await held;
      return api(path, options);
    });
    const store = createPostStore({ user: OWNER, ask });
    await store.ensure([1001]);

    const favourited = store.toggleFavorite(1001);
    const voted = store.vote(1001, 1);
    await favourited;
    await vi.waitFor(() =>
      expect(ask).toHaveBeenCalledWith("/posts/1001.json", expect.anything()),
    );
    await new Promise((resolve) => setTimeout(resolve, 10));
    send(undefined);
    await voted;

    expect(site.votes.get(1001)).toBe(1);
    expect(store.votes.get(1001)).toBe(1);
    expect(store.posts.get(1001)).toMatchObject({
      score: 4,
      up_score: 4,
      fav_count: 3,
    });
  });

  it("takes a vote back where the site refused it", async () => {
    const { store } = await opened();
    stubDanbooru({
      refuse: { match: () => true, status: 403, message: "Access denied" },
    });

    await expect(store.vote(1001, -1)).rejects.toThrow("Access denied");

    expect(store.votes.get(1001)).toBe(0);
    expect(store.posts.get(1001)).toMatchObject({ score: 3, down_score: 0 });
  });
});
