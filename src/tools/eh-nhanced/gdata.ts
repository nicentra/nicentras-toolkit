// The site's API of its galleries (`gdata`): a gallery's title and its
// torrents' hashes, and which galleries are versions of one (#105). It is
// asked from the background script, without the browser's cookies, so that
// nothing of an account goes with it.
import { isMoment } from "@/kept/record";
import { API } from "./site";

/** A gallery as its address names it: its number and its token. */
export type Named = { gid: string; token: string };

/** A gallery's id: digits. */
export const isGid = (value: unknown): value is string =>
  typeof value === "string" && /^\d{1,10}$/.test(value);

/** A gallery's token, as the site writes it: ten hexadecimal digits. */
export const isToken = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{10}$/.test(value);

/** The most galleries the API answers of at once. */
export const BATCH = 25;

/** How long the API may take, in ms, as the script's requests. */
const REQUEST_TIME = 30_000;

/**
 * What the API says of `galleries`, at most `BATCH` of them, an entry each as
 * it writes it, with an `error` where it can't tell one; null where it did not
 * answer.
 */
async function askGalleries(
  galleries: readonly Named[],
): Promise<Record<string, unknown>[] | null> {
  try {
    const response = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        method: "gdata",
        gidlist: galleries.map(({ gid, token }) => [Number(gid), token]),
        namespace: 1,
      }),
      credentials: "omit",
      signal: AbortSignal.timeout(REQUEST_TIME),
    });
    const { gmetadata } = (await response.json()) as { gmetadata?: unknown };
    if (!Array.isArray(gmetadata)) return null;
    return (gmetadata as unknown[]).filter(
      (entry): entry is Record<string, unknown> =>
        typeof entry === "object" && entry !== null,
    );
  } catch {
    return null;
  }
}

/** What tells a gallery's versions: the number of its first one, and when it was posted itself. */
export type Version = {
  first: string;
  /** In ms since the epoch, or null where the API does not say. */
  posted: number | null;
};

/**
 * The versions of `galleries`, by their numbers, or null where the API did
 * not answer. Two galleries are versions of one where their first ones are
 * the same. One that was never updated has none named, and is its own first;
 * so is one the API can't tell, which then is no version of another.
 */
export async function askVersions(
  galleries: readonly Named[],
): Promise<Map<string, Version> | null> {
  const entries = await askGalleries(galleries);
  if (!entries) return null;
  const said = new Map(entries.map((entry) => [String(entry.gid), entry]));
  return new Map(
    galleries.map(({ gid }) => {
      const { first_gid: first, posted } = said.get(gid) ?? {};
      const number = String(first);
      const at = Number(posted) * 1_000;
      return [
        gid,
        { first: isGid(number) ? number : gid, posted: isMoment(at) ? at : null },
      ];
    }),
  );
}

/** What the site's API says of a gallery. */
export type Gallery = {
  /** Its title, its references decoded, or nothing where the API gives none. */
  title: string;
  /** The hashes of its torrents, its outdated ones' too, in lower case. */
  hashes: string[];
};

/**
 * A gallery as the site's API says it (`gdata`), or null where the API did
 * not answer, or answered an error. Its title is the one the script names a
 * torrent after: the Japanese one, else the romanized one. Asked without the
 * browser's cookies.
 */
export async function askGallery(gid: string, token: string): Promise<Gallery | null> {
  const [gallery] = (await askGalleries([{ gid, token }])) ?? [];
  if (!gallery || "error" in gallery) return null;
  const { title, title_jpn: titleJpn, torrents } = gallery;
  const given = [titleJpn, title].find(
    (one): one is string => typeof one === "string" && one !== "",
  );
  return {
    title: decodeEntities(given ?? "").trim(),
    hashes: (Array.isArray(torrents) ? (torrents as unknown[]) : [])
      .map((torrent) => (torrent as { hash?: unknown } | null)?.hash)
      .filter((hash) => typeof hash === "string")
      .map((hash) => hash.toLowerCase()),
  };
}

/** The named references the site's titles are written with: those of HTML's escaping. */
const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

/**
 * Text with its character references decoded, without reading it as HTML:
 * a number (`&#39;`, `&#x27;`), or one of the names the site escapes with.
 * Another name is left as it is written.
 */
export function decodeEntities(text: string): string {
  return text.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (reference, name: string) => {
    if (!name.startsWith("#")) return NAMED[name] ?? reference;
    const code =
      name[1] === "x" || name[1] === "X"
        ? Number.parseInt(name.slice(2), 16)
        : Number.parseInt(name.slice(1), 10);
    const isCharacter =
      code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
    return isCharacter ? String.fromCodePoint(code) : "\ufffd";
  });
}
