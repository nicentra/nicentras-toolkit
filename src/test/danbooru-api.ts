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

/** Whether `id` is one an `id:` names, in the forms of Danbooru's help: a list, a bound or a range. */
function isIn(id: number, value: string): boolean {
  const bound = value.match(/^(>=?|<=?)(\d+)$/);
  const range = value.match(/^(\d*)(\.\.\.?)(\d*)$/);
  if (bound) {
    const n = Number(bound[2]);
    if (bound[1] === ">") return id > n;
    if (bound[1] === ">=") return id >= n;
    return bound[1] === "<" ? id < n : id <= n;
  }
  if (range) {
    const to = range[3] ? Number(range[3]) : Number.POSITIVE_INFINITY;
    return id >= Number(range[1]) && (range[2] === "..." ? id < to : id <= to);
  }
  return value.split(",").map(Number).includes(id);
}

/**
 * Whether a post is one of a search, as Danbooru reads it: terms side by side
 * all hold, `or` holds looser than that, a group stands in parentheses, and
 * `-` excludes. `order:` and `limit:` say nothing of which posts. Each `id:`
 * but the last is passed over, as Danbooru's help says that two of one
 * metatag do not work.
 */
function finds(
  query: string,
  post: StandInPost,
  isFavorite: (name: string) => boolean,
): boolean {
  const tags = new Set(
    [
      post.tag_string_artist,
      post.tag_string_copyright,
      post.tag_string_character,
      post.tag_string_general,
      post.tag_string_meta,
    ].flatMap((list) => list.split(" ")),
  );
  // A parenthesis is a group's where a term begins with it, and closes one where no tag's is open.
  const words: string[] = [];
  let depth = 0;
  for (const written of query.split(/\s+/).filter(Boolean)) {
    let word = written;
    const opening = word.match(/^-?\(+/)?.[0] ?? "";
    for (const sign of opening) words.push(sign);
    depth += opening.replace("-", "").length;
    word = word.slice(opening.length);
    let closing = 0;
    const count = (sign: string) => word.split(sign).length - 1;
    while (depth > 0 && word.endsWith(")") && count(")") > count("(")) {
      word = word.slice(0, -1);
      closing += 1;
      depth -= 1;
    }
    if (word) words.push(word);
    for (let n = 0; n < closing; n += 1) words.push(")");
  }
  const lastId = words.findLastIndex((word) => word.startsWith("id:"));
  let at = 0;

  function holds(word: string, place: number): boolean {
    if (word.startsWith("-")) return !holds(word.slice(1), place);
    const [, name = "", value = ""] = word.match(/^([a-z]+):(.*)$/i) ?? [];
    if (name === "order" || name === "limit") return true;
    if (name === "id") return place !== lastId || isIn(post.id, value);
    if (name === "rating") return value.split(",").includes(post.rating);
    if (name === "fav") return isFavorite(value.toLowerCase());
    return tags.has(word.toLowerCase());
  }
  function all(): boolean {
    let held = true;
    while (at < words.length && words[at] !== ")" && words[at] !== "or") {
      const excluded = words[at] === "-" && words[at + 1] === "(";
      if (excluded) at += 1;
      if (words[at] === "(") {
        at += 1;
        const inside = either();
        at += 1;
        held = inside !== excluded && held;
      } else {
        held = holds(words[at] ?? "", at) && held;
        at += 1;
      }
    }
    return held;
  }
  function either(): boolean {
    let held = all();
    while (words[at] === "or") {
      at += 1;
      held = all() || held;
    }
    return held;
  }
  return either();
}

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

  /** The posts of the request's search. */
  const found = (url: URL) =>
    [...posts.values()].filter((post) =>
      finds(
        url.searchParams.get("tags") ?? "",
        post,
        (name) => user?.name.toLowerCase() === name && state.favorites.has(post.id),
      ),
    );

  function search(url: URL): Answer {
    const tags = url.searchParams.get("tags") ?? "";
    // The newest first, whatever order `id:` names them in, or the best first.
    const listed = found(url).sort((a, b) =>
      /(^|\s)order:score(\s|$)/.test(tags) && a.score !== b.score
        ? b.score - a.score
        : b.id - a.id,
    );
    const limit = Number(url.searchParams.get("limit") ?? 20);
    return {
      status: 200,
      body: listed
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
        return { status: 200, body: { counts: { posts: found(url).length } } };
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
