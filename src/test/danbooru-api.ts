// Danbooru's API as the preview asks it, answered from the stand-in's posts
// (`POSTS` of `danbooru.ts`) in the shapes of the real answers (#46's
// `danbooru-real/api.json`), and of the script's reading where an account was
// needed to see one (votes and favourites). The unit tests answer the page's
// requests with it, and the browser tests' stand-in Danbooru answers Firefox's
// with it, after checking a write as Rails does (`tests/e2e/danbooru.ts`).
import {
  ARTISTS,
  DANBOORU_USER,
  type DanbooruUser,
  PAGES,
  POSTS,
  type StandInArtist,
  type StandInPost,
} from "./danbooru.ts";

/** An answer: its status, and its body as JSON (none for 204). */
export type Answer = { status: number; body?: unknown };

export type DanbooruApi = {
  /** The answer to a request of the API, or null where it is none of its routes. */
  answer(method: string, url: URL): Answer | null;
  /** The posts, with their counts as votes and favourites changed them. */
  posts: Map<number, StandInPost>;
  /** The artists there is an entry of, by their tag. */
  artists: Map<string, StandInArtist>;
  /** The account's favourites. */
  favorites: Set<number>;
  /** The account's votes, by post: 1 or −1. */
  votes: Map<number, 1 | -1>;
};

const NOT_FOUND: Answer = {
  status: 404,
  body: { success: false, message: "That record was not found." },
};

/**
 * `value` with only the fields `only` names, as `only=` has Danbooru answer:
 * `id,tag[post_count]` has the id, and of the tag its count alone.
 */
function only(value: object, fields: string | null): object {
  if (!fields) return value;
  // Split at the commas that are in no brackets.
  const wanted = new Map(
    (fields.match(/[^,[]+(\[[^\]]*\])?/g) ?? []).map((field) => {
      const [name = "", inner] = field.split("[");
      return [name, inner?.slice(0, -1) ?? null];
    }),
  );
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => wanted.has(key))
      .map(([key, held]: [string, unknown]) => {
        const inner = wanted.get(key) ?? null;
        const within = (item: unknown) =>
          typeof item === "object" && item !== null ? only(item, inner) : item;
        return [key, Array.isArray(held) ? held.map(within) : within(held)];
      }),
  );
}

/** The ids an `id:` names, as `id:1,2,3`. */
const idsOf = (term: string) =>
  term
    .slice("id:".length)
    .split(",")
    .map(Number)
    .filter((id) => Number.isInteger(id));

/**
 * The API of a stand-in Danbooru signed in as `user` (nobody where null),
 * whose account has favourited `favorites` and voted `votes` already.
 */
export function danbooruApi({
  user = DANBOORU_USER,
  favorites = [],
  votes = [],
}: {
  user?: DanbooruUser;
  favorites?: number[];
  votes?: [number, 1 | -1][];
} = {}): DanbooruApi {
  const posts = new Map([...POSTS].map(([id, post]) => [id, { ...post }]));
  const state: DanbooruApi = {
    posts,
    artists: new Map(ARTISTS),
    favorites: new Set(favorites),
    votes: new Map(votes),
    answer,
  };

  function search(url: URL): Answer {
    const terms = (url.searchParams.get("tags") ?? "").split(" ").filter(Boolean);
    const idTerm = terms.find((term) => term.startsWith("id:"));
    const favTerm = terms.find((term) => term.toLowerCase().startsWith("fav:"));
    const page = Number(url.searchParams.get("page") ?? 1);
    let found: StandInPost[] = idTerm
      ? idsOf(idTerm).flatMap((id) => posts.get(id) ?? [])
      : (PAGES[page - 1] ?? []).flatMap((id) => posts.get(id) ?? []);
    if (favTerm) {
      const name = favTerm.slice("fav:".length).toLowerCase();
      found =
        user?.name.toLowerCase() === name
          ? found.filter((post) => state.favorites.has(post.id))
          : [];
    }
    // Danbooru lists the newest first, whatever order `id:` names them in.
    found.sort((a, b) => b.id - a.id);
    const limit = Number(url.searchParams.get("limit") ?? 20);
    return {
      status: 200,
      body: found
        .slice(0, limit)
        .map((post) => only(post, url.searchParams.get("only"))),
    };
  }

  function artistsOf(url: URL): Answer {
    const names = (url.searchParams.get("search[name_comma]") ?? "").split(",");
    return {
      status: 200,
      body: names
        .flatMap((name) => state.artists.get(name) ?? [])
        .slice(0, Number(url.searchParams.get("limit") ?? 20))
        .map((artist) => only(artist, url.searchParams.get("only"))),
    };
  }

  function votesOf(url: URL): Answer {
    const params = url.searchParams;
    const asked = Number(params.get("search[user_id]"));
    const ids = (params.get("search[post_id]") ?? "").split(",").map(Number);
    if (!user || asked !== user.id) return { status: 200, body: [] };
    const listed = ids.flatMap((id) => {
      const score = state.votes.get(id);
      return score === undefined
        ? []
        : [{ id: id * 10, post_id: id, user_id: user.id, score, is_deleted: false }];
    });
    const limit = Number(params.get("limit") ?? 20);
    return {
      status: 200,
      body: listed.slice(0, limit).map((vote) => only(vote, params.get("only"))),
    };
  }

  function favorite(id: number, on: boolean): Answer {
    const post = posts.get(id);
    if (!post || !user) return NOT_FOUND;
    if (on && !state.favorites.has(id)) {
      state.favorites.add(id);
      post.fav_count += 1;
    } else if (!on && state.favorites.delete(id)) {
      post.fav_count -= 1;
    }
    return on
      ? { status: 201, body: { id: id * 10, post_id: id, user_id: user.id } }
      : { status: 204 };
  }

  function vote(id: number, score: 1 | -1 | 0): Answer {
    const post = posts.get(id);
    if (!post || !user) return NOT_FOUND;
    const was = state.votes.get(id) ?? 0;
    post.score += score - was;
    post.up_score += Number(score === 1) - Number(was === 1);
    post.down_score -= Number(score === -1) - Number(was === -1);
    if (score === 0) {
      state.votes.delete(id);
      return { status: 204 };
    }
    state.votes.set(id, score);
    return {
      status: 201,
      body: { id: id * 10, post_id: id, user_id: user.id, score, is_deleted: false },
    };
  }

  function answer(method: string, url: URL): Answer | null {
    const path = url.pathname;
    const post = path.match(/^\/posts\/(\d+)\.json$/);
    const votes = path.match(/^\/posts\/(\d+)\/votes\.json$/);
    const unfavorite = path.match(/^\/favorites\/(\d+)\.json$/);
    if (method === "GET") {
      if (path === "/posts.json") return search(url);
      if (post) {
        const found = posts.get(Number(post[1]));
        return found
          ? { status: 200, body: only(found, url.searchParams.get("only")) }
          : NOT_FOUND;
      }
      if (path === "/counts/posts.json")
        return { status: 200, body: { counts: { posts: posts.size } } };
      if (path === "/artists.json") return artistsOf(url);
      if (path === "/post_votes.json") return votesOf(url);
      return null;
    }
    const denied: Answer = {
      status: 403,
      body: { success: false, message: "Access denied" },
    };
    if (method === "POST" && path === "/favorites.json")
      return user ? favorite(Number(url.searchParams.get("post_id")), true) : denied;
    if (method === "DELETE" && unfavorite)
      return user ? favorite(Number(unfavorite[1]), false) : denied;
    if (votes && (method === "POST" || method === "DELETE")) {
      if (!user) return denied;
      const score = method === "DELETE" ? 0 : Number(url.searchParams.get("score"));
      return score === 1 || score === -1 || score === 0
        ? vote(Number(votes[1]), score)
        : { status: 422, body: { success: false, message: "Score must be 1 or -1" } };
    }
    return null;
  }

  return state;
}
