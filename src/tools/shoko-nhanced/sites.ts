// The sites whose pages are about a series (#129): what is particular to each
// is its entry of the table here. The next site is one more entry, and its
// `matches` in `src/entrypoints/shoko-nhanced.content.ts`.
//
// A page is told by its address, and by what it says of itself, which the
// content script reads from it (`says`). Nothing is drawn in it.
//
// Seen on 2027-01-01, each as its entry says. AniDB's pages were not: they
// show a script a check for bots. Its addresses are all that is read of them.
import { type Reading, readName, wholeName } from "./titles";

/** The tool's page of the options page, by its name in an address. */
export const SECTION = "shoko-nhanced";

/** What a page says of itself, beside its address, as it is written there. */
export type Said = {
  /** What its heading says, and where that leads. */
  heading: string | null;
  headingLink: string | null;
  /** The other titles it gives the series. */
  titles: string[];
  /** Who the series is for, as MyAnimeList has it. */
  rating: string | null;
};

/** A page of one of the sites: its address, and what it says. */
export type Page = Said & { url: string };

/** A page that says nothing but its address. */
export const SAYS_NOTHING: Said = {
  heading: null,
  headingLink: null,
  titles: [],
  rating: null,
};

/** What a page is about, as its address and it say. */
export type Subject =
  /** A series, by its number on one of the sites about anime. */
  | { by: "anidb" | "mal" | "anilist"; id: number }
  /** An episode, by AniDB's number of it. */
  | { by: "episode"; id: number }
  /** A series or an episode, by its name on a host, in the ways that can be read. */
  | { by: "name"; readings: readonly Reading[] };

export type SiteId = "anidb" | "anilist" | "mal" | "hanime" | "hstream";

export type Site = {
  id: SiteId;
  /** What the site calls itself. */
  name: string;
  origin: string;
  /** What a page is about; null for one that is about no series. */
  about(url: URL, page: Said): Subject | null;
  /** What a page of the site says of itself. */
  says?(page: Document): Partial<Said>;
};

/** A number in an address, where there is one. */
const number = (given: string | null | undefined): number | null =>
  given && /^[1-9]\d{0,9}$/.test(given) ? Number(given) : null;

const byNumber = (
  by: Exclude<Subject["by"], "name">,
  given: string | null | undefined,
): Subject | null => {
  const id = number(given);
  return id ? { by, id } : null;
};

/** What an element says, on one line. */
const textOf = (element: Element | null | undefined): string | null =>
  element?.textContent?.replace(/\s+/g, " ").trim() || null;

/** The last step of an address's path. */
const nameIn = (path: string, pattern: RegExp): string | null =>
  pattern.exec(path)?.[1]?.toLowerCase() ?? null;

const HSTREAM_NAME = /^\/hentai\/([^/]+)\/?$/;

/**
 * The name of a page of hstream.moe's. An episode's heading leads to its
 * series, so its address is the series' with the episode behind it, whatever
 * the series' name ends in.
 */
function hstreamReadings(name: string, { headingLink }: Said): readonly Reading[] {
  const link = headingLink && URL.canParse(headingLink) ? new URL(headingLink) : null;
  const series = link && nameIn(link.pathname, HSTREAM_NAME);
  if (series === name) return [wholeName(name)];
  const episode =
    series && name.startsWith(`${series}-`) && name.slice(series.length + 1);
  if (series && episode && /^\d{1,4}$/.test(episode))
    return readName(`${series}-episode-${episode}`, { seasonToo: false });
  return readName(name, { seasonToo: false });
}

export const SITES: readonly Site[] = [
  {
    id: "anidb",
    name: "AniDB",
    origin: "https://anidb.net",
    about(url) {
      const old = url.pathname === "/perl-bin/animedb.pl" && url.searchParams;
      if (old)
        return old.get("show") === "anime"
          ? byNumber("anidb", old.get("aid"))
          : old.get("show") === "ep"
            ? byNumber("episode", old.get("eid"))
            : null;
      const [, anime, episode] =
        /^\/(?:(?:anime\/|a)(\d+)|(?:episode\/|e)(\d+))(?:\/|$)/.exec(url.pathname) ??
        [];
      return byNumber("anidb", anime) ?? byNumber("episode", episode);
    },
  },
  {
    // An app that goes from page to page without a load; its HTML is empty.
    id: "anilist",
    name: "AniList",
    origin: "https://anilist.co",
    about: (url) =>
      byNumber("anilist", /^\/anime\/(\d+)(?:\/|$)/.exec(url.pathname)?.[1]),
  },
  {
    id: "mal",
    name: "MyAnimeList",
    origin: "https://myanimelist.net",
    about: (url) => byNumber("mal", /^\/anime\/(\d+)(?:\/|$)/.exec(url.pathname)?.[1]),
    // `<span class="dark_text">Rating:</span> Rx - Hentai`
    says(page) {
      const label = [...page.querySelectorAll("span.dark_text")].find(
        (span) => textOf(span) === "Rating:",
      );
      return {
        rating: textOf(label?.parentElement)?.replace("Rating:", "").trim() || null,
      };
    },
  },
  {
    // Made with Astro. A page is an episode's; a series has none of its own.
    id: "hanime",
    name: "hanime.tv",
    origin: "https://hanime.tv",
    about(url) {
      const name = nameIn(url.pathname, /^\/videos\/hentai\/([^/]+)\/?$/);
      return name
        ? { by: "name", readings: readName(name, { seasonToo: true }) }
        : null;
    },
    // `<h1>Made-up Story 1</h1>`, and the other titles in an `<h3>` each, with
    // one `<span>` and nothing else in it.
    says: (page) => ({
      heading: textOf(page.querySelector("h1")),
      titles: [...page.querySelectorAll("h3")]
        .filter(
          ({ children }) => children.length === 1 && children[0]?.localName === "span",
        )
        .map((title) => textOf(title) ?? ""),
    }),
  },
  {
    // Made with Laravel and Livewire.
    id: "hstream",
    name: "hstream.moe",
    origin: "https://hstream.moe",
    about(url, page) {
      const name = nameIn(url.pathname, HSTREAM_NAME);
      return name ? { by: "name", readings: hstreamReadings(name, page) } : null;
    },
    // `<h1><a href="…/hentai/made-up-story-s2">Made-up Story! 2 - 1</a></h1>`,
    // then the Japanese title alone in a `<p>`.
    says(page) {
      const heading = page.querySelector("h1");
      const after = [...page.querySelectorAll("p")].find(
        (text) =>
          heading &&
          heading.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING,
      );
      return {
        heading: textOf(heading),
        headingLink: heading?.querySelector("a")?.href ?? null,
        titles: [textOf(after) ?? ""],
      };
    },
  },
];

/** The site an address is on; undefined for one of none of them. */
export const siteOf = (url: string | undefined): Site | undefined => {
  const at = url && URL.canParse(url) ? new URL(url) : null;
  return at ? SITES.find(({ origin }) => origin === at.origin) : undefined;
};

/** The sites' origins, as patterns of Firefox's: what the tool needs leave for. */
export const SITE_ORIGINS = SITES.map(({ origin }) => `${origin}/*`);

/** What a page is about: the site's entry says it. */
export function subjectOf(page: Page): { site: Site; subject: Subject } | null {
  const site = siteOf(page.url);
  const subject = site?.about(new URL(page.url), page);
  return site && subject ? { site, subject } : null;
}
