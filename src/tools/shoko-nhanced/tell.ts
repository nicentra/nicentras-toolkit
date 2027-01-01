// Which series of the owner's Shoko a page is about (#129): the rules, as pure
// functions over what the page says and what is kept of Shoko. They ask
// nothing and keep nothing.
//
// `tell` is the one to call. By a number it is told at once. By a title, "yes"
// is said only where one is equal in the one form (`titles.ts`), or the
// Japanese one names this series alone, and nothing the page or the collection
// says speaks against it. What is alike but not
// equal, what something speaks against, and two series that fit as well, are
// "maybe": the owner is asked, and the answer is known from then on.
import type { Series } from "./series";
import { type Page, type Subject, subjectOf } from "./sites";
import {
  ALIKE,
  allNumbersIn,
  begins,
  isJapanese,
  likeness,
  numbersIn,
  opens,
  type Reading,
  readTitle,
  type Title,
} from "./titles";

/** What the owner answered of a name: it is this series, or it is none of these. By AniDB's numbers. */
export type Answer = { is: number } | { not: number[] };

/** The owner's answers, by the site and the series' name there (`hstream/made-up-story`). */
export type Answers = Readonly<Record<string, Answer>>;

/** What is known beside the page and the collection. */
export type Known = {
  answers?: Answers;
  /** What AniList says of the page's number; undefined where it was not asked yet. */
  anilist?: { mal: number | null; adult: boolean };
  /**
   * What Shoko says of the page's episode: the series it is of, and its number
   * there, or null where Shoko does not have its series. Undefined where it
   * was not asked yet.
   */
  episode?: { anidb: number; episode: number | null } | null;
};

/** A series the page may be about, and the key an answer is kept under that says it is. */
export type Candidate = { series: Series; episode: number | null; key: string };

/** Which series a page is about. `said` are the answers of the owner's that it goes by. */
export type Told =
  /** No page about a series. */
  | { is: "nothing" }
  | { is: "there"; series: Series; episode: number | null; said: string[] }
  /** Up to three, the likeliest first. */
  | { is: "maybe"; candidates: Candidate[] }
  /** `regular`: the page says itself that it is of a regular anime. */
  | { is: "not"; regular: boolean; said: string[] }
  /**
   * It can't be told: what it takes was not asked yet, or AniList does not know
   * the series' number on MyAnimeList.
   */
  | { is: "unknown"; why: "asking" | "unlisted"; regular: boolean };

/** How many series the owner is asked about at most. */
const MOST_CANDIDATES = 3;

/**
 * How alike two titles have to be where another title of theirs is equal: a
 * word spelled otherwise, never another word.
 */
const SPELLED_OTHERWISE = 0.9;

/** Which series of `series` a page is about, by all that the page says. */
export function tell(series: readonly Series[], page: Page, known: Known = {}): Told {
  const found = subjectOf(page);
  if (!found) return { is: "nothing" };
  const { site, subject } = found;
  const answers = known.answers ?? {};
  return subject.by === "name"
    ? byName(series, page, subject.readings, (name) => `${site.id}/${name}`, answers)
    : byNumber(series, page, subject, { ...known, answers });
}

/** MyAnimeList's word for what the owner's Shoko looks after. */
const ADULT = /^Rx\b/;

function byNumber(
  series: readonly Series[],
  { rating }: Page,
  { by, id }: Exclude<Subject, { by: "name" }>,
  { answers, anilist, episode }: Known & { answers: Answers },
): Told {
  if (by === "episode") {
    if (episode === undefined) return { is: "unknown", why: "asking", regular: false };
    const of = episode && series.find(({ anidb }) => anidb === episode.anidb);
    return of
      ? { is: "there", series: of, episode: episode.episode, said: [] }
      : { is: "not", regular: false, said: [] };
  }
  const regular =
    by === "mal" ? !!rating && !ADULT.test(rating) : anilist?.adult === false;
  if (by === "anilist" && !anilist)
    return { is: "unknown", why: "asking", regular: false };
  const mal = by === "mal" ? id : anilist?.mal;
  if (by !== "anidb" && !mal) return { is: "unknown", why: "unlisted", regular };
  const fits = series.filter((one) =>
    by === "anidb" ? one.anidb === id : one.mal.includes(mal ?? 0),
  );
  const [only] = fits;
  if (!only) return { is: "not", regular, said: [] };
  if (fits.length === 1) return { is: "there", series: only, episode: null, said: [] };
  // AniDB has as several what MyAnimeList has as one.
  const key = `mal/${mal}`;
  const answer = answers[key];
  const said = answer && "is" in answer && fits.find((one) => one.anidb === answer.is);
  if (said) return { is: "there", series: said, episode: null, said: [key] };
  const left = fits.filter((one) => !declined(answer).includes(one.anidb));
  return left.length
    ? {
        is: "maybe",
        candidates: left
          .slice(0, MOST_CANDIDATES)
          .map((one) => ({ series: one, episode: null, key })),
      }
    : { is: "not", regular, said: [key] };
}

/** The series that an answer says it is none of. */
const declined = (answer: Answer | undefined): readonly number[] =>
  answer && "not" in answer ? answer.not : [];

/** A series' titles, read. */
type Titled = {
  series: Series;
  main: Title | undefined;
  titles: Title[];
  japanese: Title[];
};

const read = new WeakMap<Series, Titled>();

/** A series' titles are read once: a page is told against all of them. */
function titled(series: Series): Titled {
  const known = read.get(series);
  if (known) return known;
  const titles = [...series.romaji, ...series.english].map((title) => readTitle(title));
  const all = {
    series,
    // AniDB has every series' main title in romanised Japanese.
    main: series.romaji.length ? titles[0] : undefined,
    titles,
    japanese: series.japanese.map((title) => readTitle(title)),
  };
  read.set(series, all);
  return all;
}

/** What a page says its series is called, one way to read its address. */
type Called = {
  reading: Reading;
  /** The address's and the heading's, which are one title. */
  main: Title[];
  /** What else it is called there: in Japanese, and in other languages. */
  japanese: Title[];
  other: Title[];
  /** The season and the year that the main ones say; `torn` where they say two. */
  season: number | null;
  year: number | null;
  torn: boolean;
};

function calledBy({ heading, titles }: Page, reading: Reading): Called {
  const of = (text: string) => readTitle(text, reading.episode);
  const japanese = (
    heading && isJapanese(heading) ? [heading, ...titles] : titles
  ).filter(isJapanese);
  const main = [
    reading.title,
    ...(heading && !isJapanese(heading) ? [of(heading)] : []),
  ];
  const seasons = new Set(main.flatMap(({ season }) => season ?? []));
  const years = new Set(main.flatMap(({ year }) => year ?? []));
  return {
    reading,
    main,
    // Whether an episode's page has the number in its Japanese title too, or
    // that number is the season's, is not known: both are looked at (`fit`).
    japanese: japanese.map((title) => readTitle(title)),
    other: titles.filter((title) => title && !isJapanese(title)).map(of),
    season: [...seasons][0] ?? null,
    year: [...years][0] ?? null,
    torn: seasons.size > 1 || years.size > 1,
  };
}

/** How well a series fits what a page is called. */
type Fit = {
  of: Titled;
  reading: Reading;
  /** From 0, nothing alike, to 1, a title is equal. */
  alike: number;
  /** A title is equal, or the Japanese one names it alone, and nothing speaks against it. */
  clean: boolean;
  /** The page's Japanese title is one of the series'. */
  japanese: boolean;
  /** It has fewer episodes than the page's is. */
  fewer: boolean;
  /** Both say the same season, or none. */
  season: boolean;
};

const sameBase = (one: Title) => (other: Title) =>
  !!one.base && one.base === other.base;

/** Whether two titles say the same season as well. */
const sameTitle = (one: Title) => (other: Title) =>
  sameBase(one)(other) && one.season === other.season;

const shares = (some: readonly Title[], others: readonly Title[]): boolean =>
  some.some((one) => others.some(sameBase(one)));

/** The most that any of `some` is like any of `others`. */
const mostAlike = (
  some: readonly Title[],
  others: readonly Title[],
  how: (one: Title, other: Title) => number,
): number =>
  Math.max(0, ...some.flatMap((one) => others.map((other) => how(one, other))));

/** How alike two titles are, or how much of the one the other is that it begins with. */
function alike(one: Title, other: Title): number {
  const letters = likeness(one, other);
  if (letters >= ALIKE) return letters;
  if (!begins(one, other)) return 0;
  const [a, b] = [one.base.length, other.base.length];
  return 0.7 + (0.1 * Math.min(a, b)) / Math.max(a, b);
}

/** How well a series fits; null where nothing of it is alike. */
function fit(called: Called, of: Titled, all: readonly Titled[]): Fit | null {
  const { main, japanese, other, season, year, torn, reading } = called;
  const { series, titles } = of;

  const ownJapanese = shares(japanese, of.japanese);
  // A title in another language, and the Japanese one, are often the same for
  // each season, or for a part that its own title tells. So they count less.
  const byMain = mostAlike(main, titles, alike);
  const byOther = ownJapanese
    ? 1
    : Math.max(
        mostAlike(other, titles, alike),
        mostAlike(japanese, of.japanese, alike),
      );
  const most = Math.max(byMain, 0.95 * byOther);
  if (!most) return null;

  const sameYear = (title: Title) =>
    title.year === year || (title.year === null && series.year === year);
  const same = (title: Title) => title.season === season && sameYear(title);
  const equal = titles.some((title) => same(title) && main.some(sameBase(title)));
  // Another title is equal, and the main ones differ by no more than how a word is spelled.
  const spelled =
    (ownJapanese || shares(other, titles)) &&
    titles.some(
      (title) =>
        same(title) &&
        main.some(
          (one) =>
            likeness(one, title) >= SPELLED_OTHERWISE &&
            numbersIn(one) === numbersIn(title),
        ),
    );

  const fewer =
    !!reading.episode && series.total !== null && reading.episode > series.total;
  const against =
    torn ||
    fewer ||
    saysOtherSeason(called, of) ||
    // AniDB puts the year behind a title that another series has as well.
    (year === null && !!of.main?.year) ||
    (!ownJapanese && japanese.length > 0 && isAnothers(japanese, of, all));
  return {
    of,
    reading,
    alike: most,
    clean: (equal || spelled || isNamed(called, of, all)) && !against,
    japanese: ownJapanese,
    fewer,
    season: titles.some((title) => title.season === season && shares(main, [title])),
  };
}

/**
 * Whether the page's Japanese title names this series, and nothing else of the
 * collection is called what the page is, and what else the page calls it is
 * how the series' own title begins, or has a word of it spelled otherwise: the
 * sites leave out what a long title goes on with. A page that says more than
 * the series does is of what goes on from it, which often has its Japanese
 * title.
 */
function isNamed(
  { main, japanese }: Called,
  of: Titled,
  all: readonly Titled[],
): boolean {
  const names = (one: Titled) =>
    japanese.some((title) => one.japanese.some(sameTitle(title)));
  const isCalledSo = (one: Titled) =>
    main.some((title) => one.titles.some(sameTitle(title)));
  const isShort = (one: Title) =>
    of.titles.some(
      (title) =>
        allNumbersIn(one) === allNumbersIn(title) &&
        (one.base === title.base ||
          opens(one, title) ||
          (one.words.length === title.words.length && likeness(one, title) >= ALIKE)),
    );
  return (
    names(of) &&
    main.every(isShort) &&
    !all.some((other) => other !== of && (names(other) || isCalledSo(other)))
  );
}

/** Whether the series says it is another season than the page does, in any of its titles that counts. */
function saysOtherSeason(called: Called, { main, titles, japanese }: Titled): boolean {
  const { season, reading } = called;
  if (main && main.season !== null && main.season !== season) return true;
  // "Story" and "Story 2" are both titles of the second season.
  if (
    season === null &&
    titles.some((title) => title.season !== null && shares(called.main, [title]))
  )
    return true;
  // The page says it in its Japanese title alone. A number there that is the
  // episode's says nothing.
  return called.japanese.some(
    (title) =>
      title.season !== null &&
      title.season !== season &&
      title.season !== reading.episode &&
      !japanese.some((own) => own.season === title.season && sameBase(own)(title)),
  );
}

/**
 * Whether the page's Japanese title is another series' of the collection. Not
 * another season's, nor that of the series which this one goes on from: a
 * second season often has the first one's.
 */
const isAnothers = (
  japanese: readonly Title[],
  of: Titled,
  all: readonly Titled[],
): boolean =>
  all.some(
    (other) =>
      other !== of &&
      shares(japanese, other.japanese) &&
      !shares(other.titles, of.titles) &&
      !other.titles.some((title) =>
        of.titles.some(
          (own) => title.base.length < own.base.length && begins(title, own),
        ),
      ),
  );

function byName(
  series: readonly Series[],
  page: Page,
  readings: readonly Reading[],
  keyOf: (name: string) => string,
  answers: Answers,
): Told {
  const [first, second] = readings;
  if (!first) return { is: "nothing" };
  // The name as it stands is this page's alone where its number can be an
  // episode's: what is answered of it says nothing of the other episodes.
  const keys = readings.map(({ name }) => keyOf(name));
  const key = (at: Reading) => keyOf(at.name);
  const answered = (at: Reading | undefined) => {
    const answer = at && answers[key(at)];
    return answer && "is" in answer
      ? series.find(({ anidb }) => anidb === answer.is)
      : undefined;
  };
  const there = (found: Series, at: Reading, said: string[] = []): Told => ({
    is: "there",
    series: found,
    episode: at.episode,
    said,
  });

  const saidOfPage = answered(second);
  if (second && saidOfPage) return there(saidOfPage, second, [key(second)]);
  const said = answered(first);
  const tooFew = !!said?.total && !!first.episode && first.episode > said.total;
  if (said && !tooFew) return there(said, first, [key(first)]);

  const all = series.map(titled);
  const no = readings.map((at) => declined(answers[key(at)]));
  const refused = (at: Reading, { anidb }: Series) =>
    !!(at === first ? no.some((not) => not.includes(anidb)) : no[1]?.includes(anidb));
  const [fits = [], others = []] = readings.map((at) => {
    const called = calledBy(page, at);
    return all
      .flatMap((of) => fit(called, of, all) ?? [])
      .filter(({ of }) => !refused(at, of.series));
  });

  const clean = fits.filter((one) => one.clean);
  // The number is a season's, not an episode's: one that has an episode of its
  // own alone, as a name with both says both.
  const seasons = others.filter(
    (one) => one.clean && (one.of.series.total === null || one.of.series.total === 1),
  );
  const noSuchEpisode =
    tooFew || fits.some((one) => one.fewer && one.season && one.alike === 1);
  const fitting = clean.length || noSuchEpisode ? [...clean, ...seasons] : clean;
  // Of two that are called the same, the Japanese title says which. Of two
  // seasons it does not: the second often has the first one's.
  const japanese =
    clean.length && seasons.length ? [] : fitting.filter((one) => one.japanese);
  const [only, ...rest] = japanese.length === 1 ? japanese : fitting;
  if (only && !rest.length) return there(only.of.series, only.reading);
  if (said) return there(said, first, [key(first)]);

  // Once the owner said "none of these", the name is asked about no more.
  const asked = [
    ...(no.some((not) => not.length) ? [] : fits),
    ...(no[1]?.length ? [] : others.filter((one) => !refused(first, one.of.series))),
  ].toSorted((one, other) => rank(other) - rank(one));
  const candidates = asked
    .filter((one, at) => asked.findIndex((other) => other.of === one.of) === at)
    .slice(0, MOST_CANDIDATES)
    .map(({ of, reading, fewer }) => ({
      series: of.series,
      episode: fewer && second ? null : reading.episode,
      key: key(fewer && second ? second : reading),
    }));
  if (candidates.length) return { is: "maybe", candidates };
  return {
    is: "not",
    regular: false,
    said: keys.filter((_, at) => no[at]?.length),
  };
}

/** How likely a series is the page's, against another that may be. */
const rank = ({ alike: how, clean, japanese, season, fewer }: Fit): number =>
  how +
  (clean ? 0.1 : 0) +
  (japanese ? 0.05 : 0) +
  (season ? 0.05 : 0) -
  (fewer ? 0.05 : 0);
