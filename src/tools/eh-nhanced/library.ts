// What the tool knows of the owner's LANraragi (#105): of each archive there
// whose gallery can be told, the gallery's number, its token and the
// archive's id, and nothing of its title, its tags or its file; which
// galleries are versions of one; and how the last asking went. The background
// script writes it (`library-asking.ts`), the options page counts it, and a
// site's page only hears that it changed.
import { storage } from "#imports";
import { isGid, isToken, type Version } from "./gdata";
import { isArchiveId } from "./lanraragi";
import { defineRecord, isMoment } from "./record";
import { getLanraragi, type Lanraragi, setLanraragi } from "./settings";

/** An archive of the library, and the gallery it is of: one of two galleries is here twice. */
export type Archive = {
  gid: string;
  token: string;
  /** The archive's id in LANraragi. */
  id: string;
} & Partial<Version>;

/** The library, as LANraragi last listed it. */
export type Library = {
  /** When it was asked, in ms since the epoch. */
  at: number;
  /** How many archives it has. */
  total: number;
  /** Of how many of them the gallery can be told. */
  told: number;
  archives: Archive[];
};

/** How the last asking went: when, and what stood in the way, if anything did. */
export type Asked = { at: number; failed: string | null };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

/** What a gallery's versions are told by, by its rule. */
function readVersion({ first, posted }: Record<string, unknown>): Version | null {
  return isGid(first) ? { first, posted: isMoment(posted) ? posted : null } : null;
}

/** The library as it is kept, by its rule: null where there is none. */
export function readLibrary(value: unknown): Library | null {
  if (!isObject(value)) return null;
  const { at, total, told, archives } = value;
  if (!isMoment(at) || !isCount(total) || !isCount(told) || !Array.isArray(archives))
    return null;
  return {
    at,
    total,
    told,
    archives: (archives as unknown[]).flatMap((archive) => {
      if (!isObject(archive)) return [];
      const { gid, token, id } = archive;
      if (!isGid(gid) || !isToken(token) || !isArchiveId(id)) return [];
      return [{ gid, token, id, ...readVersion(archive) }];
    }),
  };
}

/** How the last asking went, by its rule: null where nothing was asked. */
export function readAsked(value: unknown): Asked | null {
  if (!isObject(value) || !isMoment(value.at)) return null;
  return {
    at: value.at,
    failed: typeof value.failed === "string" ? value.failed : null,
  };
}

/** A value that is there or not, read by `read`. */
function keptOrNot<T>(key: `local:${string}`, read: (value: unknown) => T | null) {
  const item = storage.defineItem<T>(key);
  return {
    get: async () => read(await item.getValue()),
    set: (value: T) => item.setValue(value),
    forget: () => item.removeValue(),
    /** Hear of each change, wherever it is made. Gives back what stops it. */
    watch: (heard: (value: T | null) => void) =>
      item.watch((value) => heard(read(value))),
  };
}

export const LIBRARY = keptOrNot("local:ehNhanced.library", readLibrary);
export const ASKED = keptOrNot("local:ehNhanced.libraryAsked", readAsked);

/** The versions of the galleries a list showed, which are not the library's, by their numbers. */
export const VERSIONS = defineRecord("version", (value) => {
  const version = isObject(value) ? readVersion(value) : null;
  return version && isObject(value) && isMoment(value.at)
    ? { ...version, at: value.at }
    : null;
});

/** Forget the library, and everything that was asked for it. */
export async function forgetLibrary(): Promise<void> {
  await Promise.all([LIBRARY.forget(), ASKED.forget(), VERSIONS.forget()]);
}

/**
 * Keep `changes` of LANraragi's settings. At another address is another
 * library, and at none there is none: what was known is forgotten, once the
 * address is kept, as what is being asked looks at it before it stays.
 */
export async function keepLanraragi(changes: Partial<Lanraragi>): Promise<void> {
  const before = await getLanraragi();
  await setLanraragi(changes);
  if (changes.url !== undefined && changes.url !== before.url) await forgetLibrary();
}

/** What is known of a listed gallery: it is in the library, or an earlier version of it is. */
export type Known =
  | { gid: string; mark: "have" }
  /** When the version in the library was posted, in ms since the epoch, where that is known. */
  | { gid: string; mark: "newer"; posted: number | null };

/**
 * What the library has of the galleries `gids`, with the versions known of
 * those it has not. Of the versions of one gallery, the one with the highest
 * number is the newest: a gallery is newer than the library's where its
 * number is higher than that of each version the library has.
 */
export function knownOf(
  gids: readonly string[],
  library: Library,
  versions: ReadonlyMap<string, Version>,
): Known[] {
  const have = new Set(library.archives.map(({ gid }) => gid));
  /** The newest of each gallery's versions in the library, by the first one. */
  const newest = new Map<string, Archive>();
  for (const archive of library.archives) {
    // One not asked of yet counts as its own first, which it is where the other names it.
    const first = archive.first ?? archive.gid;
    const before = newest.get(first);
    if (!before || Number(archive.gid) > Number(before.gid)) newest.set(first, archive);
  }
  return gids.flatMap((gid): Known[] => {
    if (have.has(gid)) return [{ gid, mark: "have" }];
    const first = versions.get(gid)?.first;
    const ours = first === undefined ? undefined : newest.get(first);
    return ours && Number(gid) > Number(ours.gid)
      ? [{ gid, mark: "newer", posted: ours.posted ?? null }]
      : [];
  });
}
