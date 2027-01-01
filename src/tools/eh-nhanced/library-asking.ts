// The owner's LANraragi and the site's API asked for the marks of the
// library (#105), in the background script. A page of the site is answered
// from what is kept, at once; what is asked anew after that changes what is
// kept, which the page hears of.
//
// LANraragi is asked for its archives where the last answer is older than a
// quarter of an hour, and by a click on the options page. The site's API is
// asked which galleries are versions of one: once of each gallery of the
// library, and of each that a page lists, 25 to a request, one request after
// the other and a few at a time.
import { type Browser, browser } from "wxt/browser";
import { storage } from "#imports";
import { keptAwake } from "@/background/awake";
import { mayReach } from "./address";
import { askVersions, BATCH, type Named } from "./gdata";
import { askArchives, galleriesOf, isArchiveId, readerAddress } from "./lanraragi";
import {
  type Archive,
  ASKED,
  type Known,
  knownOf,
  LIBRARY,
  type Library,
  VERSIONS,
} from "./library";
import { isMoment } from "./record";
import { getLanraragi, type Lanraragi } from "./settings";
import { wordsOf } from "./torrent";
import { Failure } from "./transmission";

const MINUTE = 60_000;

/** How old LANraragi's last answer may be before a page has it asked again, in ms. */
export const FRESH = 15 * MINUTE;

/** How long what did not answer, LANraragi or the site's API, is not asked again, in ms. */
export const HOLD = 5 * MINUTE;

/** How many requests go to the site's API one after the other, and the pause after them, in ms. */
export const IN_A_ROW = 4;
export const PAUSE = 5_000;

/** Whether `at` lies `time` or more back, or ahead, as where the clock was set back. */
const isPast = (at: number, time: number) => {
  const since = Date.now() - at;
  return since >= time || since < 0;
};

/** What of the library is known of `galleries`, from what is kept. */
export async function knownGalleries(galleries: readonly Named[]): Promise<Known[]> {
  const library = await LIBRARY.get();
  if (!library) return [];
  const gids = galleries.map(({ gid }) => gid);
  return knownOf(gids, library, await VERSIONS.get(gids));
}

/**
 * Ask anew what is due, for a page that lists `galleries`: LANraragi for its
 * archives, then the site's API for the versions it has not told yet.
 * Nothing is asked where the owner gave no address, or Firefox no leave for
 * it. What stands in the way is kept for the options page.
 */
export async function lookAgain(galleries: readonly Named[]): Promise<void> {
  const { url } = await getLanraragi();
  if (!url || !(await mayReach(url))) return;
  const [library, asked] = await Promise.all([LIBRARY.get(), ASKED.get()]);
  const due = asked?.failed
    ? isPast(asked.at, HOLD)
    : !library || isPast(library.at, FRESH);
  if (due) await askLibrary();
  await tellVersions(galleries);
}

/** The asking of LANraragi that is under way, and the settings it goes by. */
let asking: { by: string; answer: Promise<Library> } | null = null;

/**
 * Ask LANraragi for its archives now, and keep what it says; what came of it,
 * in words. One that is under way with the same settings is waited for
 * instead.
 */
export async function askLibrary(): Promise<{ connected: boolean; words: string }> {
  const lanraragi = await getLanraragi();
  const by = JSON.stringify(lanraragi);
  while (asking && asking.by !== by) await asking.answer.catch(() => undefined);
  const mine = (asking ??= { by, answer: readArchives(lanraragi) });
  try {
    const { total, told } = await mine.answer;
    return {
      connected: true,
      words: `Connected to LANraragi: it has ${archives(total)}, and the gallery of ${told} can be told.`,
    };
  } catch (error) {
    return { connected: false, words: wordsOf(error) };
  } finally {
    if (asking === mine) asking = null;
  }
}

const archives = (count: number) => `${count} ${count === 1 ? "archive" : "archives"}`;

async function readArchives(lanraragi: Lanraragi): Promise<Library> {
  if (!lanraragi.url) throw new Failure("Give LANraragi's address first.");
  if (!(await mayReach(lanraragi.url)))
    throw new Failure("The extension may not reach that address yet: allow it first.");
  try {
    const listed = await askArchives(lanraragi);
    const at = Date.now();
    const told = listed.flatMap((archive) => {
      const galleries = isArchiveId(archive.arcid) ? galleriesOf(archive) : [];
      return galleries.length ? [{ id: archive.arcid as string, galleries }] : [];
    });
    const found: Archive[] = told.flatMap(({ id, galleries }) =>
      galleries.map(({ gid, token }) => ({ gid, token, id })),
    );
    const versions = await VERSIONS.get(found.map(({ gid }) => gid));
    const library = await changeLibrary(lanraragi.url, (before) => {
      // What the site's API said of a gallery is asked once.
      const known = new Map(before?.archives.map((archive) => [archive.gid, archive]));
      return {
        at,
        total: listed.length,
        told: told.length,
        archives: found.map((archive) => {
          const { first, posted = null } =
            known.get(archive.gid) ?? versions.get(archive.gid) ?? {};
          return first ? { ...archive, first, posted } : archive;
        }),
      };
    });
    if (!library) throw new Failure("The address was changed meanwhile.");
    await ASKED.set({ at, failed: null });
    return library;
  } catch (error) {
    await ASKED.set({ at: Date.now(), failed: wordsOf(error) });
    throw error;
  } finally {
    if (!(await isAt(lanraragi.url))) await ASKED.forget();
  }
}

/** The changes of the library, one after the other, so that none is lost. */
let changing: Promise<unknown> = Promise.resolve();

/**
 * Keep what `change` makes of the library at `url`, if anything: null where
 * the address is another by now. That is looked at once it is kept as well:
 * the options page changes the address first and forgets the library then, so
 * that one of the two comes last.
 */
function changeLibrary(
  url: string,
  change: (library: Library | null) => Library | null,
): Promise<Library | null> {
  const changed = changing
    .catch(() => undefined)
    .then(async () => {
      if (!(await isAt(url))) return null;
      const library = change(await LIBRARY.get());
      if (library) await LIBRARY.set(library);
      if (await isAt(url)) return library;
      await LIBRARY.forget();
      return null;
    });
  changing = changed;
  return changed;
}

/** Whether the library is still the one at `url`. */
const isAt = async (url: string) => (await getLanraragi()).url === url;

/** The galleries of the pages that were opened, whose versions are to be asked for, by their numbers. */
const listed = new Map<string, Named>();

/** Whether the versions are being asked for, which one asking at a time does. */
let telling: Promise<void> | null = null;

/** When the site's API last did not answer: kept until Firefox is closed, as this script stops when idle. */
const NO_ANSWER_AT = storage.defineItem<number>("session:ehNhanced.noVersionsAt");

/**
 * Ask the site's API for the versions it was not asked for yet: of
 * `galleries` first, which a page is waiting for, then of the library's.
 */
export function tellVersions(galleries: readonly Named[]): Promise<void> {
  for (const gallery of galleries) listed.set(gallery.gid, gallery);
  return (telling ??= tell());
}

async function tell(): Promise<void> {
  let wrote = false;
  try {
    const noAnswerAt = await NO_ANSWER_AT.getValue();
    if (isMoment(noAnswerAt) && !isPast(noAnswerAt, HOLD)) return;
    for (;;) {
      const { url } = await getLanraragi();
      // The address was taken away meanwhile, and everything forgotten with it.
      if (!url && wrote) await VERSIONS.forget();
      const library = url ? await LIBRARY.get() : null;
      if (!library) return;
      const batch = await nextOf(library);
      if (!batch.length) {
        // A page that was opened meanwhile.
        if (listed.size) continue;
        return;
      }
      await myTurn();
      const versions = await askVersions(batch);
      if (!versions) {
        await NO_ANSWER_AT.setValue(Date.now());
        return;
      }
      const at = Date.now();
      const ours = new Set(library.archives.map(({ gid }) => gid));
      await VERSIONS.set(
        new Map(
          [...versions]
            .filter(([gid]) => !ours.has(gid))
            .map(([gid, version]) => [gid, { ...version, at }]),
        ),
      );
      wrote = true;
      await changeLibrary(
        url,
        (now) =>
          now && {
            ...now,
            archives: now.archives.map((archive) => ({
              ...archive,
              ...versions.get(archive.gid),
            })),
          },
      );
    }
  } finally {
    listed.clear();
    telling = null;
    if (wrote) await VERSIONS.trim();
  }
}

/** The next galleries to ask for: the pages' that nothing is known of, then the library's. */
async function nextOf({ archives }: Library): Promise<Named[]> {
  const ours = new Set(archives.map(({ gid }) => gid));
  const batch = new Map<string, Named>();
  while (listed.size && batch.size < BATCH) {
    const some = [...listed.values()].slice(0, BATCH - batch.size);
    for (const { gid } of some) listed.delete(gid);
    const known = await VERSIONS.get(some.map(({ gid }) => gid));
    for (const gallery of some)
      if (!ours.has(gallery.gid) && !known.has(gallery.gid))
        batch.set(gallery.gid, gallery);
  }
  for (const { gid, token, first } of archives) {
    if (batch.size >= BATCH) break;
    if (first === undefined) batch.set(gid, { gid, token });
  }
  return [...batch.values()];
}

/** The requests that went to the site's API since its last pause, and when the last one did. */
let inARow = 0;
let lastAt = 0;

/** Wait until another request may go to the site's API. */
async function myTurn(): Promise<void> {
  if (isPast(lastAt, PAUSE)) inARow = 0;
  if (inARow >= IN_A_ROW) {
    await new Promise((resolve) => setTimeout(resolve, PAUSE));
    inARow = 0;
  }
  inARow++;
  lastAt = Date.now();
}

/**
 * Open the archive of the gallery `gid` in LANraragi, in a new tab beside
 * the one that asked; why not, in words, where it can't be.
 */
export async function openArchive(
  gid: string,
  asker: Browser.tabs.Tab | undefined,
): Promise<string | null> {
  const [{ url }, library] = await Promise.all([getLanraragi(), LIBRARY.get()]);
  const archive = library?.archives.find((one) => one.gid === gid);
  if (!url || !archive) return "This gallery is not in your library any more.";
  await browser.tabs.create({
    url: readerAddress(url, archive.id),
    ...(asker && { windowId: asker.windowId, index: asker.index + 1 }),
  });
  return null;
}

/**
 * "Test connection" and "Ask again now" of the options page. The versions of
 * the library's galleries are asked for after it, which nothing waits for.
 */
export async function askLibraryNow(): Promise<{ connected: boolean; words: string }> {
  const answer = await askLibrary();
  if (answer.connected) void keptAwake(() => tellVersions([])).catch(() => undefined);
  return answer;
}
