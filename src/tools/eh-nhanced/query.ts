// The user script's query model, typed: a search of E-Hentai split into its
// tokens, read into what the query builder shows (an artist, content tags,
// formats, languages and the rest), and written back in one canonical form,
// in one order. The script's own comments say what each rule is for.

/** The short form of each namespace, and every alias of it, the short form included. */
const NS_ALIAS = new Map<string, Namespace>([
  ["a", "a"],
  ["artist", "a"],
  ["c", "c"],
  ["char", "c"],
  ["character", "c"],
  ["cos", "cos"],
  ["cosplayer", "cos"],
  ["f", "f"],
  ["female", "f"],
  ["g", "g"],
  ["circle", "g"],
  ["group", "g"],
  ["l", "l"],
  ["lang", "l"],
  ["language", "l"],
  ["loc", "loc"],
  ["location", "loc"],
  ["m", "m"],
  ["male", "m"],
  ["o", "o"],
  ["other", "o"],
  ["p", "p"],
  ["parody", "p"],
  ["series", "p"],
  ["r", "r"],
  ["reclass", "r"],
  ["x", "x"],
  ["mixed", "x"],
  ["tag", "tag"],
  ["title", "title"],
]);

/** A namespace in its short form. */
export type Namespace =
  | "a"
  | "c"
  | "cos"
  | "f"
  | "g"
  | "l"
  | "loc"
  | "m"
  | "o"
  | "p"
  | "r"
  | "x"
  | "tag"
  | "title";

/** The namespace an alias stands for, or null where it is none of the script's. */
export function namespaceOf(alias: string): Namespace | null {
  return NS_ALIAS.get(alias.toLowerCase()) ?? null;
}

/** The namespaces whose tags are content: the rows of the builder's "Content". */
export const CONTENT_NAMESPACES: ReadonlySet<Namespace> = new Set<Namespace>([
  "f",
  "m",
  "x",
  "c",
  "title",
  "p",
  "g",
  "cos",
  "loc",
  "r",
  "tag",
]);

/** The columns of the builder's "Content": every content namespace is in exactly one. */
export const CONTENT_COLUMNS: readonly {
  title: string;
  namespaces: readonly Namespace[];
}[] = [
  { title: "Female", namespaces: ["f"] },
  { title: "Male", namespaces: ["m"] },
  { title: "Mixed & all", namespaces: ["x", "tag"] },
  {
    title: "Parody & character",
    namespaces: ["title", "p", "c", "g", "cos", "loc", "r"],
  },
];

/** A token's sign: none, excluded (`-`) or optional (`~`). */
export type Sign = "" | "-" | "~";

/** A token of a query, as `parseToken` reads it. */
export type Token = {
  /** As it was typed. */
  raw: string;
  sign: Sign;
  /** Its namespace, or null for a plain word and a qualifier that is none of the script's. */
  ns: Namespace | null;
  /** Without its sign, its namespace, its quotes and its `$`. */
  value: string;
  /** Whether it ends in `$`: the tag exactly, not every tag that begins so. */
  exact: boolean;
  /** Whether it holds `*` or `%`, which a canonical form would change the meaning of. */
  wildcard: boolean;
};

/** How a tag is in a search: included, optional or excluded. */
export type Mode = "+" | "~" | "-";

/** The modes in the order a query has them, and the builder's rows. */
export const MODES: readonly Mode[] = ["+", "~", "-"];

/** A tag of a search, as the builder holds it. */
export type QueryTag = { ns: Namespace; value: string; mode: Mode };

/** A search, read into what the builder shows. */
export type QueryState = {
  /** The first artist without a sign. */
  artist: { value: string } | null;
  /** The content tags, by their key (`tagKey`). */
  content: Map<string, QueryTag>;
  /** The formats (`o:`), by their key. */
  format: Map<string, QueryTag>;
  /** The languages (`l:`), by their key. */
  language: Map<string, QueryTag>;
  /** Everything else, each in its canonical form. */
  rest: string[];
};

/** What tells a tag apart, whatever case it is typed in: `f:stockings`. */
export function tagKey(ns: Namespace, value: string): string {
  return `${ns}:${value.toLowerCase()}`;
}

/**
 * The tokens of a query, split at white space but not within double
 * quotes, so that `f:"big breasts"` is one.
 */
export function tokenize(query: string): Token[] {
  const raws: string[] = [];
  let current = "";
  let quoted = false;
  for (const char of query) {
    if (char === '"') {
      quoted = !quoted;
      current += char;
    } else if (!quoted && /\s/.test(char)) {
      if (current) raws.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  if (current) raws.push(current);
  return raws.map(parseToken);
}

/**
 * One token, read:
 *
 *   a:xyz      → sign "", ns "a", value "xyz", exact false
 *   a:"xyz"    → the same
 *   a:xyz$     → exact
 *   a:"xyz"$   → exact
 *   a:"xyz$"   → exact
 *   artist:xyz → the same as a:xyz
 *
 * A plain word, and a qualifier that is none of the script's (`uploader:`,
 * `gid:`, `comment:`, `favnote:`, `weak:` …), has no namespace, and is
 * written back as it was typed.
 */
export function parseToken(raw: string): Token {
  let rest = raw;

  let sign: Sign = "";
  if (rest[0] === "-" || rest[0] === "~") {
    sign = rest[0];
    rest = rest.slice(1);
  }

  let ns: Namespace | null = null;
  const prefix = /^([A-Za-z]+):/.exec(rest);
  if (prefix?.[1]) {
    ns = namespaceOf(prefix[1]);
    if (ns) rest = rest.slice(prefix[0].length);
  }

  let exact = false;
  if (rest.endsWith("$")) {
    rest = rest.slice(0, -1);
    exact = true;
  }
  if (rest.length >= 2 && rest.startsWith('"') && rest.endsWith('"')) {
    rest = rest.slice(1, -1);
    if (rest.endsWith("$")) {
      rest = rest.slice(0, -1);
      exact = true;
    }
  }

  return { raw, sign, ns, value: rest, exact, wildcard: /[*%]/.test(rest) };
}

/**
 * A token as text, in the canonical form (its sign, the short namespace,
 * the value in quotes, and `$`) where it has one. A wildcard, and what has
 * no namespace of the script's, is written as it was typed, as quotes or a
 * `$` would change what it means.
 */
export function canonicalize(token: Token): string {
  if (!token.ns || token.wildcard) return token.raw;
  return `${token.sign}${token.ns}:"${token.value}"$`;
}

/**
 * A query, read: the first artist without a sign is the artist; each
 * content tag, format and language is kept once, by its key, with the mode
 * its first sign gives it; everything else, a second or signed artist
 * among it, goes to the rest, canonical.
 */
export function parseQuery(query: string): QueryState {
  const state: QueryState = {
    artist: null,
    content: new Map(),
    format: new Map(),
    language: new Map(),
    rest: [],
  };

  for (const token of tokenize(query)) {
    const { sign, ns, value, wildcard } = token;
    if (!ns || wildcard) {
      state.rest.push(canonicalize(token));
      continue;
    }
    if (ns === "a" && sign === "" && !state.artist) {
      state.artist = { value };
      continue;
    }
    const tags =
      ns === "o"
        ? state.format
        : ns === "l"
          ? state.language
          : CONTENT_NAMESPACES.has(ns)
            ? state.content
            : null;
    if (tags) {
      const key = tagKey(ns, value);
      if (!tags.has(key)) tags.set(key, { ns, value, mode: sign || "+" });
      continue;
    }
    state.rest.push(canonicalize(token));
  }

  return state;
}

/** A tag of the builder as the query writes it: `-f:"stockings"$`. */
function written({ ns, value, mode }: QueryTag): string {
  return `${mode === "+" ? "" : mode}${ns}:"${value}"$`;
}

/**
 * The query of what the builder holds, in the script's order: the artist,
 * the content tags, the formats, the languages, then the rest; the tags of
 * each kind included first, then the optional ones, then the excluded.
 */
export function buildQuery(state: QueryState): string {
  const parts: string[] = [];
  if (state.artist) parts.push(`a:"${state.artist.value}"$`);
  for (const tags of [state.content, state.format, state.language]) {
    for (const mode of MODES) {
      for (const tag of tags.values()) if (tag.mode === mode) parts.push(written(tag));
    }
  }
  parts.push(...state.rest);
  return parts.join(" ");
}

/** The keys of a search's tags that count towards their scores: content, formats and languages. */
export function scoredKeys(state: QueryState): string[] {
  return [...state.content.keys(), ...state.format.keys(), ...state.language.keys()];
}

/** What E-Hentai allows in a search, which the builder counts. */
export const LIMITS = { characters: 200, inclusions: 5, exclusions: 10 } as const;

/**
 * What the builder counts of a query against the site's limits: its
 * characters, and its tags that are included (or optional) and excluded.
 */
export function countQuery(query: string): {
  characters: number;
  inclusions: number;
  exclusions: number;
} {
  let inclusions = 0;
  let exclusions = 0;
  for (const token of tokenize(query)) {
    if (!token.ns) continue;
    if (token.sign === "-") exclusions++;
    else inclusions++;
  }
  return { characters: query.length, inclusions, exclusions };
}
