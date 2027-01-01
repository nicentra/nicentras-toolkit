// The query model of the filter bar, as the user script has it: a search is
// split into its tokens, the bar's own tokens are read out of it (`order:`,
// `rating:`, `date:`, `fav:`), and it is written back in one order, its
// canonical form, in which a search is submitted and saved searches are
// compared.

/** Who the page says is signed in, as the bar's favourites need it. */
export type User = { id: string; name: string; signedIn: boolean };

/** The account `body`'s data attributes name, as Danbooru writes them. */
export function userOf(body: HTMLElement): User {
  const { currentUserId, currentUserName, currentUserIsAnonymous } = body.dataset;
  return {
    id: currentUserId ?? "",
    name: (currentUserName ?? "").replace(/ /g, "_"),
    signedIn: currentUserIsAnonymous === "false",
  };
}

export const RATINGS = [
  { key: "g", long: "general", label: "General" },
  { key: "s", long: "sensitive", label: "Sensitive" },
  { key: "q", long: "questionable", label: "Questionable" },
  { key: "e", long: "explicit", label: "Explicit" },
] as const;

export type RatingKey = (typeof RATINGS)[number]["key"];

/** Included (1), excluded (−1) or either (0). */
export type RatingState = 1 | -1 | 0;

/**
 * The order `rating:` and `-rating:` are written in: the old script's, so that
 * the saved searches still match.
 */
const RATING_QUERY_ORDER: readonly RatingKey[] = ["e", "q", "s", "g"];

export const ORDERS = [
  { value: "", label: "Default" },
  { value: "rank", label: "Rank" },
  { value: "score", label: "Score" },
  { value: "favcount", label: "Favcount" },
  { value: "random", label: "Random" },
] as const;

export type Fav = "" | "fav" | "-fav";

export const FAV_OPTIONS: readonly { value: Fav; label: string }[] = [
  { value: "", label: "All" },
  { value: "fav", label: "Mine" },
  { value: "-fav", label: "Not mine" },
];

export type DateMode = "on" | "from" | "until" | "between";

/** `date:` takes the range syntax of `id:`, and both its ends are within it. */
export const DATE_MODES: readonly { value: DateMode; label: string }[] = [
  { value: "on", label: "On" },
  { value: "from", label: "From" },
  { value: "until", label: "Until" },
  { value: "between", label: "Between" },
];

/** A range of days, each written `YYYY-MM-DD`; an end that is not used is empty. */
export type DateRange = { mode: DateMode; from: string; to: string };

/** A search as the bar reads it: its own parts, and every other token as it was. */
export type Query = {
  order: string;
  fav: Fav;
  ratings: Record<RatingKey, RatingState>;
  date: DateRange | null;
  rest: string[];
};

const DAY = String.raw`(\d{4}-\d{2}-\d{2})`;
const ON = new RegExp(`^${DAY}$`);
const FROM = new RegExp(String.raw`^(?:${DAY}\.\.|>=${DAY})$`);
const UNTIL = new RegExp(String.raw`^(?:\.\.${DAY}|<=${DAY})$`);
const BETWEEN = new RegExp(String.raw`^${DAY}\.\.${DAY}$`);

/** The range a `date:` token's value says, or null where it is none the bar shows. */
export function parseDateRange(value: string): DateRange | null {
  let m = value.match(ON);
  if (m?.[1]) return { mode: "on", from: m[1], to: "" };
  m = value.match(FROM);
  if (m) return { mode: "from", from: m[1] ?? m[2] ?? "", to: "" };
  m = value.match(UNTIL);
  if (m) return { mode: "until", from: "", to: m[1] ?? m[2] ?? "" };
  m = value.match(BETWEEN);
  if (m?.[1] && m[2]) {
    const [from, to] = [m[1], m[2]].sort();
    return { mode: "between", from: from ?? "", to: to ?? "" };
  }
  return null;
}

export function formatDateRange({ mode, from, to }: DateRange): string {
  if (mode === "on") return from;
  if (mode === "from") return `${from}..`;
  if (mode === "until") return `..${to}`;
  return `${from}..${to}`;
}

/** What the bar's date control says of a range. */
export function describeDateRange({ mode, from, to }: DateRange): string {
  if (mode === "on") return `On ${from}`;
  if (mode === "from") return `From ${from}`;
  if (mode === "until") return `Until ${to}`;
  return `${from} – ${to}`;
}

function ratingKey(value: string): RatingKey | null {
  return RATINGS.find((r) => r.key === value || r.long === value)?.key ?? null;
}

/**
 * The top-level tokens of a query. A group in parentheses is one token, and
 * parentheses in a tag's name (`fate_(series)`) open no group.
 */
export function tokenize(query: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let depth = 0;
  let tagParens = 0;

  for (const ch of query) {
    if (/\s/.test(ch)) {
      tagParens = 0;
      if (depth === 0) {
        if (current) tokens.push(current);
        current = "";
      } else {
        current += " ";
      }
      continue;
    }
    if (ch === "(") {
      if (/(^|[\s(])[-~]?$/.test(current)) depth++;
      else tagParens++;
    } else if (ch === ")") {
      if (tagParens > 0) tagParens--;
      else if (depth > 0) depth--;
    }
    current += ch;
  }
  if (current.trim()) tokens.push(current.trim());
  return tokens.map((token) => token.replace(/\s+/g, " "));
}

export const isOrOperator = (token: string | undefined) =>
  token !== undefined && /^or$/i.test(token);

/**
 * A query as the bar reads it. A token that stands beside `or` is the
 * operator's, and stays as it is.
 */
export function parseQuery(query: string, user: User): Query {
  const model: Query = {
    order: "",
    fav: "",
    ratings: { e: 0, q: 0, s: 0, g: 0 },
    date: null,
    rest: [],
  };
  const tokens = tokenize(query);
  tokens.forEach((token, i) => {
    const operand = isOrOperator(tokens[i - 1]) || isOrOperator(tokens[i + 1]);
    if (operand || !applyControlToken(model, token, user)) model.rest.push(token);
  });
  return model;
}

/** Read a token into the bar's part of the query, where it is the bar's. */
function applyControlToken(model: Query, token: string, user: User): boolean {
  let match = token.match(/^order:(\S+)$/i);
  if (match?.[1]) {
    if (model.order) return false;
    model.order = match[1].toLowerCase();
    return true;
  }

  match = token.match(/^(-?)fav:(\S+)$/i);
  if (match?.[2] !== undefined) {
    if (!user.signedIn || match[2].toLowerCase() !== user.name.toLowerCase())
      return false;
    model.fav = match[1] ? "-fav" : "fav";
    return true;
  }

  match = token.match(/^(-?)rating:(\S+)$/i);
  if (match?.[2] !== undefined) {
    const keys = match[2].toLowerCase().split(",").map(ratingKey);
    if (keys.includes(null)) return false;
    for (const key of keys) if (key) model.ratings[key] = match[1] ? -1 : 1;
    return true;
  }

  match = token.match(/^date:(\S+)$/i);
  if (match?.[1]) {
    const range = parseDateRange(match[1]);
    if (!range || model.date) return false;
    model.date = range;
    return true;
  }

  return false;
}

/** A query in its canonical order: the bar's parts, then the rest as it was. */
export function serializeQuery(model: Query, user: User): string {
  const parts: string[] = [];
  if (model.order) parts.push(`order:${model.order}`);
  if (model.fav && user.signedIn) parts.push(`${model.fav}:${user.name}`);
  const included = RATING_QUERY_ORDER.filter((key) => model.ratings[key] === 1);
  const excluded = RATING_QUERY_ORDER.filter((key) => model.ratings[key] === -1);
  if (included.length) parts.push(`rating:${included.join(",")}`);
  if (excluded.length) parts.push(`-rating:${excluded.join(",")}`);
  if (model.date) parts.push(`date:${formatDateRange(model.date)}`);
  parts.push(...model.rest);
  return parts.join(" ");
}

export const canonicalQuery = (query: string, user: User) =>
  serializeQuery(parseQuery(query, user), user);

/** Add a plain tag, or exclude it, keeping its place where the query has it. */
export function setTag(model: Query, tag: string, negated: boolean): void {
  const lower = tag.toLowerCase();
  const matches = (token: string) => [lower, `-${lower}`].includes(token.toLowerCase());
  const index = model.rest.findIndex(matches);
  const token = negated ? `-${tag}` : tag;
  model.rest = model.rest.filter((t) => !matches(t));
  model.rest.splice(index === -1 ? model.rest.length : index, 0, token);
}
