// What a saved search has that is new (#109): the posts of it with a number
// above the newest one it had when it was last opened. Here is how a search
// is asked for that, how fast Danbooru may be asked, and what is kept of a
// search; the page's part (`page/new-posts.ts`) asks and shows it.
//
// The search's own newest post is kept, not Danbooru's: a post is often
// given a tag minutes after it was uploaded, when the newest post of all is
// past it already.
//
// One key per search, `local:danbooruNhanced.new.<canonical query>`, so that
// a tab that opens a search and another that asks for the next one never
// write over each other. Each entry is read through its rule, and one the
// rule refuses counts as none. It goes with its saved search: writing the
// list of them (`settings.ts`) takes away what no search of it has.
import { browser } from "wxt/browser";
import { storage } from "#imports";
import { canonicalQuery, isOrOperator, tokenize } from "./query";

/** What is kept of a saved search. */
export type NewPosts = {
  /**
   * The newest post it had when it was last opened, or first looked at; 0
   * where it had none, null where that is not known yet.
   */
  newest: number | null;
  /** Whether it was opened since new posts are counted, and not only looked at. */
  opened: boolean;
  /** Danbooru's last answer: how many posts came since, or null where it gave no number. */
  count: number | null;
  /** When that was (ms since the epoch); 0 where it is to be asked anew. */
  at: number;
};

/** How long an answer is good, in every tab. */
export const GOOD_FOR = 10 * 60 * 1000;

/** The keys' common start, without the storage area. */
const PREFIX = "danbooruNhanced.new.";

const keyOf = (query: string) => `local:${PREFIX}${query}` as const;

const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0;

/** A kept entry, by its rule; null where it is none. */
export function readNewPosts(value: unknown): NewPosts | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { newest, opened, count, at } = value as Record<string, unknown>;
  if (newest !== null && !isCount(newest)) return null;
  if (count !== null && !isCount(count)) return null;
  if (typeof opened !== "boolean" || !isCount(at)) return null;
  // A number of posts is always one since a post that is known.
  if (newest === null && count !== null) return null;
  return { newest, opened, count, at };
}

/** Whether what Danbooru answered is good still. A moment to come is none. */
export const isGood = (entry: NewPosts | null | undefined, now: number): boolean =>
  !!entry && entry.at <= now && now - entry.at < GOOD_FOR;

/** What is kept of each of `queries`, in their canonical form, by it. */
export async function getNewPosts(
  queries: readonly string[],
): Promise<Map<string, NewPosts>> {
  const wanted = [...new Set(queries)];
  if (!wanted.length) return new Map();
  const kept = await storage.getItems(wanted.map(keyOf));
  return new Map(
    wanted.flatMap((query, at) => {
      const entry = readNewPosts(kept[at]?.value);
      return entry ? [[query, entry] as const] : [];
    }),
  );
}

/** Keep what is known of the search `query`, in its canonical form. */
export const setNewPosts = (query: string, entry: NewPosts): Promise<void> =>
  storage.setItem(keyOf(query), entry);

/** Hear of each change of an entry, made in any tab. Gives back what stops it. */
export function watchNewPosts(
  heard: (query: string, entry: NewPosts | null) => void,
): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>) => {
    for (const [key, { newValue }] of Object.entries(changes))
      if (key.startsWith(PREFIX))
        heard(key.slice(PREFIX.length), readNewPosts(newValue));
  };
  browser.storage.local.onChanged.addListener(listener);
  return () => browser.storage.local.onChanged.removeListener(listener);
}

/**
 * A search told without knowing who is signed in: the canonical form puts
 * the account's own `fav:` before the ratings, and the options page, where
 * the list is changed too, does not know the account.
 */
const anyonesForm = (query: string) =>
  [
    ...new Set(
      tokenize(canonicalQuery(query, { id: "", name: "", signedIn: false })).map(
        (token) => token.toLowerCase(),
      ),
    ),
  ]
    .toSorted()
    .join(" ");

/** Forget what is kept of every search that `searches`, the saved ones, do not have. */
export async function forgetOthers(
  searches: readonly { query: string }[],
): Promise<void> {
  const keys = (await browser.storage.local.getKeys()).filter((key) =>
    key.startsWith(PREFIX),
  );
  if (!keys.length) return;
  const saved = new Set(searches.map(({ query }) => anyonesForm(query)));
  const gone = keys.filter((key) => !saved.has(anyonesForm(key.slice(PREFIX.length))));
  if (gone.length)
    await storage.removeItems(gone.map((key) => `local:${key}` as const));
}

/** A search without its order, as Danbooru is asked for its newest post and its count. */
export type PlainSearch = {
  /** What it asks for, without an `id:` of its own. */
  terms: string[];
  /** Its own `id:`, without the `id:`, where it has one. */
  id: string | null;
  /** Whether it had an order of its own, so that its first page does not begin with its newest. */
  ordered: boolean;
};

/** The metatags that say an order and which posts, as the one that says only which posts. */
const ORDERED_LISTS: Record<string, string> = {
  ordfav: "fav",
  ordpool: "pool",
  ordfavgroup: "favgroup",
};

/** A metatag that would change what is asked for, wherever it stands in a token. */
const MEDDLING = /(?:^|[\s(])[-~]*(?:id|limit|random|order|ord[a-z]+):/i;

/**
 * A search without what says only how its posts are listed: its order
 * (`order:`, `random:`, and `ordfav:`, `ordpool:` and `ordfavgroup:` as the
 * `fav:`, `pool:` and `favgroup:` they order) and `limit:`, how many a page
 * has. Everything else stays as it is, a tag Danbooru does not know too.
 *
 * Null where the new posts can not be asked for: an `id:` that is excluded,
 * that there are two of, or an `id:`, an order or a limit within parentheses
 * or beside `or`, as Danbooru's help says nothing of how another `id:` would
 * count with it.
 */
export function plainSearch(query: string): PlainSearch | null {
  const tokens = tokenize(query);
  const either = tokens.some(isOrOperator);
  const plain: PlainSearch = { terms: [], id: null, ordered: false };
  for (const [i, token] of tokens.entries()) {
    const [, name = "", value = ""] = token.match(/^([a-z]+):(.+)$/i) ?? [];
    const metatag = name.toLowerCase();
    const operand = isOrOperator(tokens[i - 1]) || isOrOperator(tokens[i + 1]);
    if (!operand && (metatag === "order" || metatag === "random")) {
      plain.ordered = true;
    } else if (!operand && metatag === "limit") {
      // How many posts a page lists, and nothing of which.
    } else if (!operand && Object.hasOwn(ORDERED_LISTS, metatag)) {
      plain.ordered = true;
      plain.terms.push(`${ORDERED_LISTS[metatag]}:${value}`);
    } else if (metatag === "id" && !either && plain.id === null) {
      plain.id = value;
    } else if (MEDDLING.test(token)) {
      return null;
    } else {
      plain.terms.push(token);
    }
  }
  if (plain.id !== null && idsSince(plain.id, 0) === null) return null;
  return plain;
}

/** What Danbooru is asked for a search's newest post by. */
export const newestTags = ({ terms, id }: PlainSearch): string =>
  [...terms, ...(id === null ? [] : [`id:${id}`])].join(" ");

/**
 * What Danbooru is asked to count for a search's posts after `newest`, or
 * null where there can be none, as its own `id:` ends before. "a or b" goes
 * into parentheses: `or` holds looser than what stands side by side.
 */
export function sinceTags({ terms, id }: PlainSearch, newest: number): string | null {
  const ids = idsSince(id ?? ">0", newest);
  if (!ids) return null;
  const wanted = terms.join(" ");
  return [terms.some(isOrOperator) ? `(${wanted})` : wanted, `id:${ids}`]
    .filter(Boolean)
    .join(" ");
}

/**
 * The value of an `id:` narrowed to the posts after `newest`, as Danbooru's
 * help says that two `id:` in one search do not work: in each of the forms it
 * lists, empty where nothing is left of it, null where it is none of them.
 */
function idsSince(value: string, newest: number): string | null {
  if (/^\d+(,\d+)*$/.test(value)) {
    const left = value.split(",").filter((id) => Number(id) > newest);
    return left.length ? left.join(",") : "";
  }
  let from = 0;
  let to = Number.POSITIVE_INFINITY;
  const bound = value.match(/^(>=?|<=?)(\d+)$/);
  const range = value.match(/^(\d*)(\.\.\.?)(\d*)$/);
  if (bound) {
    const id = Number(bound[2]);
    if (bound[1] === ">") from = id + 1;
    else if (bound[1] === ">=") from = id;
    else to = bound[1] === "<" ? id - 1 : id;
  } else if (range && (range[1] || range[3])) {
    if (range[1]) from = Number(range[1]);
    if (range[3]) to = Number(range[3]) - (range[2] === "..." ? 1 : 0);
  } else {
    return null;
  }
  from = Math.max(from, newest + 1);
  if (from > to) return "";
  return to === Number.POSITIVE_INFINITY ? `>${from - 1}` : `${from}..${to}`;
}

/**
 * How many requests may follow right on each other. Danbooru lets ten reads
 * through in a burst, and asks for about one a second over a longer time:
 * half of its ten are left to the page's own and the preview's.
 */
export const BURST = 5;
const EACH = 1000;

/**
 * How long to wait before Danbooru is asked again, in ms, where it was asked
 * at each of `times`: nothing while fewer than `BURST` are still to be made
 * up for, one a second.
 */
export function pauseBefore(times: readonly number[], now: number): number {
  let left = BURST;
  let last = Number.NEGATIVE_INFINITY;
  for (const time of times.filter((t) => t <= now).toSorted((a, b) => a - b)) {
    left = Math.min(BURST, left + (time - last) / EACH) - 1;
    last = time;
  }
  left = Math.min(BURST, left + (now - last) / EACH);
  return left >= 1 ? 0 : Math.ceil((1 - left) * EACH);
}
