// The posts the preview has read, and the account's favourites and votes of
// them, as the user script keeps them: read in batches of forty, those
// closest to the post shown first, one batch after another so that the API
// is asked gently, and with the account's favourites and votes of each
// batch beside it. A vote or a favourite counts on the page at once, and is
// taken back where the site refuses it.
import type { User } from "../../query";
import { type Ask, api } from "./api";
import { batches, POST_FIELDS, type Post, readPost, readPosts } from "./post";

export type PostStore = {
  posts: Map<number, Post>;
  /** The posts the account has favourited, of those read. */
  favorites: Set<number>;
  /** The account's vote of each post read: 1, −1, or 0 for none. */
  votes: Map<number, number>;
  /** Told when the account's favourites or votes, or a post's counts, were read anew. */
  onChange: (() => void) | null;
  /**
   * Read the posts of `ids`, those closest to `ids[center]` first. The
   * promise is kept once every one of them was asked for.
   */
  ensure(ids: readonly number[], center?: number): Promise<unknown>;
  /** Favourite the post, or take the favourite back. */
  toggleFavorite(id: number): Promise<void>;
  /** Vote the post up (1) or down (−1); the same vote again takes it back. */
  vote(id: number, score: 1 | -1): Promise<void>;
};

const logged = (what: string) => (error: unknown) =>
  console.error(`[Danbooru nHanced] ${what}`, error);

export function createPostStore({
  user,
  ask = api,
}: {
  user: User;
  ask?: Ask;
}): PostStore {
  const requests = new Map<number, Promise<void>>();
  let queue: Promise<void> = Promise.resolve();

  const store: PostStore = {
    posts: new Map(),
    favorites: new Set(),
    votes: new Map(),
    onChange: null,
    ensure,
    toggleFavorite,
    vote,
  };

  function ensure(ids: readonly number[], center = 0) {
    for (const chunk of batches(ids, center, requests)) {
      const request = queue
        .then(() => fetchChunk(chunk))
        .catch((error: unknown) => {
          logged("Failed to load posts")(error);
          for (const id of chunk) requests.delete(id);
        });
      queue = request;
      for (const id of chunk) requests.set(id, request);
    }
    return Promise.all(ids.map((id) => requests.get(id) ?? Promise.resolve()));
  }

  async function fetchChunk(ids: number[]) {
    const idList = ids.join(",");
    if (user.signedIn) void fetchUserState(idList, ids.length);
    const posts = readPosts(
      await ask("/posts.json", {
        params: { tags: `id:${idList}`, limit: ids.length, only: POST_FIELDS },
      }),
    );
    for (const post of posts) store.posts.set(post.id, post);

    // A post the `id:` search hides (a deleted one) is read by itself.
    const absent = ids.filter((id) => !store.posts.has(id));
    await Promise.all(
      absent.map(async (id) => {
        const post = readPost(
          await ask(`/posts/${id}.json`, { params: { only: POST_FIELDS } }).catch(
            () => null,
          ),
        );
        if (post) store.posts.set(id, post);
      }),
    );
  }

  async function fetchUserState(idList: string, limit: number) {
    const [favorites, votes] = await Promise.all([
      ask("/posts.json", {
        params: { tags: `id:${idList} fav:${user.name}`, limit, only: "id" },
      }).catch(() => []),
      ask("/post_votes.json", {
        params: {
          "search[user_id]": user.id,
          "search[post_id]": idList,
          "search[is_deleted]": "false",
          limit,
          only: "post_id,score",
        },
      }).catch(() => []),
    ]);
    for (const { id } of listOf(favorites)) {
      if (typeof id === "number") store.favorites.add(id);
    }
    for (const { post_id, score } of listOf(votes)) {
      if (typeof post_id === "number" && typeof score === "number")
        store.votes.set(post_id, Math.sign(score));
    }
    store.onChange?.();
  }

  // The writes of each post made here: how many are under way, and how
  // many were begun or done. A post's counts read again are passed over
  // where a write was under way as they came, or was begun or done since
  // they were asked: the site may have answered before it took the write.
  const writes = new Map<number, { under: number; made: number }>();
  const writesOf = (id: number) => {
    let of = writes.get(id);
    if (!of) writes.set(id, (of = { under: 0, made: 0 }));
    return of;
  };
  async function write(id: number, request: () => Promise<unknown>) {
    const of = writesOf(id);
    of.under += 1;
    of.made += 1;
    try {
      await request();
    } finally {
      of.under -= 1;
      of.made += 1;
    }
  }

  // A post's counts and the account's vote, which the site may change by
  // itself (an account that upvotes what it favourites).
  async function refresh(id: number) {
    const asked = writesOf(id).made;
    const [post, votes] = await Promise.all([
      ask(`/posts/${id}.json`, { params: { only: POST_FIELDS } }),
      ask("/post_votes.json", {
        params: {
          "search[user_id]": user.id,
          "search[post_id]": id,
          "search[is_deleted]": "false",
          only: "score",
        },
      }),
    ]);
    const now = writesOf(id);
    if (now.under > 0 || now.made !== asked) return;
    const read = readPost(post);
    if (read) store.posts.set(id, read);
    const [vote] = listOf(votes);
    store.votes.set(id, typeof vote?.score === "number" ? Math.sign(vote.score) : 0);
    store.onChange?.();
  }

  async function toggleFavorite(id: number) {
    const post = store.posts.get(id);
    const wasFavorite = store.favorites.has(id);
    const apply = (favorite: boolean) => {
      if (favorite) store.favorites.add(id);
      else store.favorites.delete(id);
      if (post) post.fav_count += favorite ? 1 : -1;
    };
    apply(!wasFavorite);
    try {
      await write(id, () =>
        wasFavorite
          ? ask(`/favorites/${id}.json`, { method: "DELETE" })
          : ask("/favorites.json", { method: "POST", params: { post_id: id } }),
      );
    } catch (error) {
      apply(wasFavorite);
      throw error;
    }
    refresh(id).catch(logged("Failed to refresh post"));
  }

  async function vote(id: number, score: 1 | -1) {
    const post = store.posts.get(id);
    const previous = store.votes.get(id) ?? 0;
    const next = previous === score ? 0 : score;
    const apply = (from: number, to: number) => {
      store.votes.set(id, to);
      if (!post) return;
      post.score += to - from;
      post.up_score += Number(to === 1) - Number(from === 1);
      post.down_score -= Number(to === -1) - Number(from === -1);
    };
    apply(previous, next);
    try {
      await write(id, () =>
        next === 0
          ? ask(`/posts/${id}/votes.json`, { method: "DELETE" })
          : ask(`/posts/${id}/votes.json`, { method: "POST", params: { score: next } }),
      );
    } catch (error) {
      apply(next, previous);
      throw error;
    }
  }

  return store;
}

/** The objects of a list the API answered. */
const listOf = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          typeof item === "object" && item !== null,
      )
    : [];
