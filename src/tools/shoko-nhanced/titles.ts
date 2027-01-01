// A series' title read into what can be compared (#129), however it is
// written: as a word of a site's address (`made-up-story-s2`), as a page's
// heading ("Made-up Story! 2 - 1"), or as Shoko has it ("Made-up Story 2 The
// Animation"). Pure functions on text, which know of no site and no series.
//
// The one form (`base`) is what the lead tried on a real collection: lower
// case, no accents, letters and digits alone, "the animation" and "OVA" left
// out, `wo` as `o`, and the long vowels `ou`, `oo` and `uu` as short ones. A
// number of a season and a year at the end are no part of it, but stand beside
// it, so that they can be held against each other.

/** A title in the one form. */
export type Title = {
  /** Its letters and digits, without the season and the year. */
  base: string;
  /** Its words, for what one title has more than another. */
  words: readonly string[];
  /** Which season it says it is: null where it says none, and for a first one. */
  season: number | null;
  /** The year it ends in. */
  year: number | null;
};

/** The roman numerals a season is written with. `i`, `v` and `x` alone are letters too. */
const ROMAN = new Map([
  ["ii", 2],
  ["iii", 3],
  ["iv", 4],
  ["vi", 6],
  ["vii", 7],
  ["viii", 8],
]);

const ORDINALS = new Map([
  ["first", 1],
  ["second", 2],
  ["third", 3],
  ["fourth", 4],
  ["fifth", 5],
  ["sixth", 6],
]);

const KANJI = "一二三四五六七八九十";

/** The highest number that is taken for a season. */
const MOST_SEASONS = 20;

/** Whether a text is written in Japanese, at least in part. */
export const isJapanese = (text: string): boolean =>
  /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(text);

/** Where a Japanese word and a Latin one meet: "猫THE" is two, and so is "猫2THE". */
const BETWEEN =
  /(?<=\p{Script=Latin})(?=(?!\p{Script=Latin})\p{L})|(?<=(?!\p{Script=Latin})\p{L}\p{N}*)(?=\p{Script=Latin})/gu;

/**
 * The words of a text, in lower case: runs of letters and digits, full-width
 * ones as the plain ones they stand for, without the accents of Latin letters
 * (Japanese marks that make another letter stay). An apostrophe parts no word.
 */
export function wordsIn(text: string): string[] {
  const plain = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(BETWEEN, " ");
  return plain.match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** Words as one, the long vowels short: the same however it is spaced. */
const joined = (words: readonly string[]): string =>
  words
    .map((word) => (word === "wo" ? "o" : word))
    .join("")
    .replace(/o[ou]+/g, "o")
    .replace(/u{2,}/g, "u");

/** The words without those that say what a thing is, not what it is called. */
function withoutKind(words: readonly string[]): string[] {
  const left: string[] = [];
  for (let at = 0; at < words.length; at++) {
    if (words[at] === "the" && words[at + 1] === "animation") at++;
    else if (words[at] !== "ova") left.push(words[at] ?? "");
  }
  // A title of nothing else is called that.
  return left.length ? left : [...words];
}

/** A number of a season: no leading zero, and not too high. */
function seasonNumber(word: string | undefined): number | null {
  if (!word || !/^[1-9]\d?$/.test(word)) return null;
  const number = Number(word);
  return number <= MOST_SEASONS ? number : null;
}

/** What a word says of a season at its end, and the rest of it: "story2", "物語第2期". */
function gluedSeason(word: string): { season: number; rest: string } | null {
  const japanese = /^(.*?)第?([1-9]\d?|[一二三四五六七八九十])(?:期|シーズン)$/u.exec(
    word,
  );
  const [, rest = "", number = ""] = japanese ?? /^(.*\D)([1-9]\d?)$/u.exec(word) ?? [];
  const season = KANJI.indexOf(number) + 1 || seasonNumber(number);
  // A letter with a number behind it is one word ("v2"), a Japanese one is two.
  if (!number || !season || (rest.length === 1 && !isJapanese(rest))) return null;
  return { season, rest };
}

/** A season at the end of `words`, and the words before it; null where there is none. */
function seasonAtEnd(
  words: readonly string[],
): { season: number; before: string[] } | null {
  const last = words.at(-1) ?? "";
  const before = words.at(-2) ?? "";
  // A title that is nothing but a number is called that.
  const found = (season: number | null | undefined, count: number) =>
    season && words.length > count
      ? { season, before: words.slice(0, words.length - count) }
      : null;

  const counted = /^(\d{1,2})(?:st|nd|rd|th)$/.exec(before)?.[1];
  const glued = gluedSeason(last);
  return (
    (before === "season" ? found(seasonNumber(last), 2) : null) ??
    (last === "season"
      ? found(ORDINALS.get(before) ?? seasonNumber(counted), 2)
      : null) ??
    found(seasonNumber(/^s0?(\d{1,2})$/.exec(last)?.[1]), 1) ??
    found(ROMAN.get(last), 1) ??
    found(seasonNumber(last), 1) ??
    (glued?.rest
      ? { season: glued.season, before: [...words.slice(0, -1), glued.rest] }
      : found(glued?.season, 1))
  );
}

/** Whether a word is a year a series can be of. */
const isYear = (word: string | undefined): boolean =>
  !!word && /^(?:19[5-9]\d|20\d\d)$/.test(word);

/** A title of words, in the one form. */
function titleOf(given: readonly string[]): Title {
  let words = withoutKind(given);
  let season: number | null = null;
  let year: number | null = null;
  // The two stand in either order: "Story 2 (2018)", "Story 2018 2".
  for (let turn = 0; turn < 2; turn++) {
    if (year === null && words.length > 1 && isYear(words.at(-1))) {
      year = Number(words.at(-1));
      words = words.slice(0, -1);
    }
    const found: ReturnType<typeof seasonAtEnd> =
      season === null ? seasonAtEnd(words) : null;
    if (found) {
      season = found.season;
      words = withoutKind(found.before);
    }
  }
  return { base: joined(words), words, season: season === 1 ? null : season, year };
}

/** What a Japanese title can end in that is no part of it: which episode or volume it is. */
const JAPANESE_PART = /[\s#]*第?\s*(?:\d+|[一二三四五六七八九十]+)\s*[話巻]$/u;

/**
 * A title as it is given, without the episode it ends in where the page is of
 * that one: "Made-up Story 2 - 1" is of episode 1.
 */
export function readTitle(text: string, episode: number | null = null): Title {
  const words = wordsIn(text.normalize("NFKC").trim().replace(JAPANESE_PART, ""));
  if (episode === null || words.length < 2 || Number(words.at(-1)) !== episode)
    return titleOf(words);
  const ep = words.length > 2 && saysEpisode(words.at(-2));
  return titleOf(words.slice(0, ep ? -2 : -1));
}

/** Whether what follows a word is an episode's number. */
const saysEpisode = (word: string | undefined): boolean =>
  word === "ep" || word === "episode";

/** One way to read the name that a page has in its address. */
export type Reading = {
  /** The name without its episode, as the address has it. */
  name: string;
  title: Title;
  episode: number | null;
};

/** A name in an address as its words, with what is said of it read. */
const reading = (words: readonly string[], episode: number | null): Reading => ({
  name: words.join("-"),
  title: titleOf(words),
  // What is before the first has no number a series' episodes have.
  episode: episode || null,
});

/** A name that is a series' alone, whatever it ends in. */
export const wholeName = (name: string): Reading => reading(wordsIn(name), null);

/**
 * The ways to read a name that is a series' or an episode's, the likeliest
 * first. What follows "ep" or "episode" is the episode, and so is a number at
 * the end, but for a year and for what follows "season". Where a site writes a
 * season as it writes an episode (`seasonToo`), the other way to read such a
 * number is as the season's.
 */
export function readName(
  name: string,
  { seasonToo }: { seasonToo: boolean },
): Reading[] {
  const words = wordsIn(name);
  const last = words.at(-1) ?? "";
  const before = words.at(-2);
  const whole = reading(words, null);
  if (words.length < 2 || !/^\d{1,4}$/.test(last) || before === "season")
    return [whole];
  if (saysEpisode(before))
    return words.length > 2 ? [reading(words.slice(0, -2), Number(last))] : [whole];
  if (isYear(last)) return [whole];
  const first = reading(words.slice(0, -1), Number(last));
  // A name that has its season already has its episode after it, and no more.
  const other = seasonToo && !first.title.season && whole.title.season;
  return other ? [first, whole] : [first];
}

/** How alike two titles are in the one form: 1 where they are equal, 0 where nothing is the same. */
export function likeness(one: Title, other: Title): number {
  const [a, b] = [one.base, other.base];
  const longer = Math.max(a.length, b.length);
  if (!a || !b) return 0;
  if (a === b) return 1;
  // What cannot be alike enough is not counted out.
  if (Math.abs(a.length - b.length) / longer > 1 - ALIKE) return 0;
  return 1 - distance(a, b) / longer;
}

/** How alike two titles are at least that are said to be alike. */
export const ALIKE = 0.8;

/** How many letters have to be changed, put in or taken out to make `a` of `b`. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next.push(
        Math.min(
          (row[j] ?? 0) + 1,
          (next[j - 1] ?? 0) + 1,
          (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
        ),
      );
    row = next;
  }
  return row[b.length] ?? 0;
}

/**
 * The numbers in a title before its season, also those in the middle of it:
 * "Story 2: The Town" is not "Story: The Town", however alike the letters are.
 */
export const numbersIn = ({ words }: Title): string =>
  words
    .flatMap((word) => {
      const roman = ROMAN.get(word);
      return roman ? [roman] : (word.match(/\d+/g) ?? []).map(Number);
    })
    .join(" ");

/** The numbers in a title, its season the last: "Story 2" and "Story 2: The Town" have the same. */
export const allNumbersIn = (title: Title): string =>
  [numbersIn(title), title.season ?? ""].join(" ").trim();

/** Whether `long` begins with all of `short`, by whole words, and goes on. */
export const opens = (short: Title, long: Title): boolean =>
  long.words.some(
    (_, at) => at > 0 && joined(long.words.slice(0, at)) === short.base,
  ) && short.base !== long.base;

/** How many letters a title has at least that another one can begin with. */
const ENOUGH = 8;

/**
 * Whether the one title is how the other begins, by whole words: a subtitle
 * that a site leaves out, or a word such as "special" that it adds. A short
 * word that many titles begin with is none.
 */
export function begins(one: Title, other: Title): boolean {
  const [short, long] =
    one.base.length < other.base.length ? [one, other] : [other, one];
  if (short.base.length < ENOUGH && short.words.length < 3) return false;
  return opens(short, long);
}
