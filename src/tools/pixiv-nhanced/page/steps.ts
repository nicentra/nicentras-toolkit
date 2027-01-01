// What sharing a work does on pixiv, once its link is copied: it bookmarks
// the work and follows the artist, in pixiv's own page, as the owner would.
// Each step reads first what pixiv says (`api.ts`), so that nothing the
// owner did by hand is done twice or undone, and reads it again until pixiv
// says it is done, for a bounded time. A step that did not happen says why,
// and the next still runs. Signed out, nothing is done. Nothing here needs a
// click of the owner's: Danbooru nHanced has the steps run on a work of a
// page the extension opened (#76, #80).
//
// - The bookmark is pixiv's own request (`addBookmark`, `deleteBookmark`),
//   not a click on pixiv's heart: a click on the heart of a work bookmarked
//   goes to the bookmark's edit page and takes nothing back (pixiv's code),
//   so the undo could not be one, and both are pixiv's requests alike. The
//   page's heart is pixiv's own drawing, which does not hear of a request
//   made beside it: it shows what it showed until the page is loaded again.
// - The follow is a click on pixiv's own Follow button, as a follow may
//   carry a reCAPTCHA token that only the page's code makes. It is clicked
//   only where pixiv's button would follow (`followsOnClick`): a click on it
//   where pixiv says the artist is followed unfollows them. The page's code
//   may not have taken the button yet: it is clicked again, now and then,
//   while pixiv still says the artist is not followed and the button still
//   would follow.
import {
  addBookmark,
  type Asker,
  askerOf,
  deleteBookmark,
  readFollowed,
  readWork,
} from "./api";
import { followButtonOf, followsOnClick, pageData } from "./pixiv";

/**
 * What came of a step: done now, so already (or, undoing, not so in the
 * first place), not asked for (`off`), or not done: pixiv's control for it
 * was not there, pixiv did not say it was done in time, or pixiv refused it.
 */
export type Outcome = "done" | "already" | "off" | "missing" | "slow" | "refused";

/**
 * What came of sharing a work: pixiv signed out, its page not one the tool
 * reads (no `__NEXT_DATA__`), the work not given by pixiv, or each step, and
 * the artist's name.
 */
export type Shared =
  | NotBegun
  | { bookmark: Outcome; follow: Outcome; artist: string | null };

/** What came of taking a share back: as a share's, of the bookmark alone. */
export type Undone = NotBegun | { bookmark: Outcome };

/**
 * How long pixiv may take to say that a step is done, how often the page is
 * looked at (`look`) and pixiv asked again (`ask`), and how long the page's
 * code is given to take a click on Follow before it is clicked again
 * (`again`), in ms.
 */
export type Times = { step: number; look: number; ask: number; again: number };

export const TIMES: Times = { step: 10_000, look: 50, ask: 500, again: 3_000 };

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** What `look` sees once it sees anything, or null once `ms` are up. */
async function until<T>(
  look: () => Promise<T | null | undefined | false> | T | null | undefined | false,
  ms: number,
  every: number,
): Promise<T | null> {
  const end = Date.now() + ms;
  for (;;) {
    const seen = await look();
    if (seen) return seen;
    if (Date.now() >= end) return null;
    await pause(every);
  }
}

/** What the steps work with: pixiv's asker, and the work as pixiv gives it. */
type Begun = { asker: Asker; work: NonNullable<Awaited<ReturnType<typeof readWork>>> };

/** Why the steps cannot begin. */
export type NotBegun = { signedOut: true } | { unread: true } | { gone: true };

/** Read the page and the work, or say why the steps cannot begin. */
async function begin(document: Document, id: string): Promise<Begun | NotBegun> {
  const page = pageData(document);
  if (!page) return { unread: true };
  if (!page.signedIn) return { signedOut: true };
  const asker = askerOf(page, document.location.origin);
  const work = await readWork(asker, id);
  return work ? { asker, work } : { gone: true };
}

/**
 * Click pixiv's own heart on the work's thumbnail, where there is one that
 * can be clicked and that draws the work as pixiv says it is (`bookmarked`);
 * null where there is none (#95). Its heart in a list is a toggle, unlike
 * the one of the work's own page.
 */
export type Press = (bookmarked: boolean) => HTMLButtonElement | null;

/**
 * Bookmark the work, or take the bookmark back: by a click on pixiv's own
 * heart where `press` makes one, so that the list shows it, else by pixiv's
 * own request.
 */
async function bookmark(
  { asker, work }: Begun,
  id: string,
  want: boolean,
  times: Times,
  press?: Press,
): Promise<Outcome> {
  if (!!work.bookmark === want) return "already";
  let now = work;
  const isDone = async () => {
    now = (await readWork(asker, id)) ?? now;
    return !!now.bookmark === want;
  };
  const heart = press?.(!!work.bookmark);
  if (heart) {
    if (await until(isDone, times.again, times.ask)) return "done";
    // pixiv is at it still, which its heart says by being off; where it is not,
    // the click did nothing, and the tool asks itself.
    if (heart.disabled)
      return (await until(isDone, times.step, times.ask)) ? "done" : "slow";
  }
  const took = now.bookmark
    ? await deleteBookmark(asker, now.bookmark)
    : await addBookmark(asker, id);
  if (!took) return "refused";
  return (await until(isDone, times.step, times.ask)) ? "done" : "slow";
}

/**
 * Follow the artist by pixiv's own Follow button, where pixiv says the
 * account does not follow them yet; done once pixiv says it does.
 */
async function follow(
  document: Document,
  { asker, work }: Begun,
  times: Times,
): Promise<Outcome> {
  if ((await readFollowed(asker, work.userId)) === true) return "already";
  const end = Date.now() + times.step;
  let clicked = false;
  let clickedAt = 0;
  let asked = Date.now();
  let found = false;
  for (;;) {
    const button = followButtonOf(document, work.userId);
    found ||= !!button;
    if (
      button &&
      followsOnClick(button) &&
      (!clicked || Date.now() >= clickedAt + times.again)
    ) {
      button.click();
      clicked = true;
      clickedAt = Date.now();
    }
    if (Date.now() >= asked + times.ask) {
      asked = Date.now();
      // Followed by now: by the click, or by the owner meanwhile.
      if ((await readFollowed(asker, work.userId)) === true)
        return clicked ? "done" : "already";
    }
    if (Date.now() >= end) {
      if (clicked && (await readFollowed(asker, work.userId)) === true) return "done";
      return found ? "slow" : "missing";
    }
    await pause(times.look);
  }
}

/**
 * Share the work `id` the page shows: bookmark it, unless `bookmarks` says
 * not to, and follow its artist where `follows` says so, each where it is not
 * so already. Signed out, nothing is done.
 */
export async function share(
  document: Document,
  id: string,
  { follows, bookmarks = true }: { follows: boolean; bookmarks?: boolean },
  times: Times = TIMES,
): Promise<Shared> {
  const begun = await begin(document, id);
  if (!("asker" in begun)) return begun;
  const bookmarked = bookmarks ? await bookmark(begun, id, true, times) : "off";
  const followed = follows ? await follow(document, begun, times) : "off";
  return {
    bookmark: bookmarked,
    follow: followed,
    artist: begun.work.userName || null,
  };
}

/** Take a share of the work back: its bookmark, where it has one. The follow stays. */
export const undo = (
  document: Document,
  id: string,
  times: Times = TIMES,
): Promise<Undone> => setBookmark(document, id, false, { times });

/**
 * Have the work `id` bookmarked, or not (`want`), from any page of pixiv's:
 * the preview's heart (#95), which may click pixiv's own (`press`).
 */
export async function setBookmark(
  document: Document,
  id: string,
  want: boolean,
  { press, times = TIMES }: { press?: Press; times?: Times } = {},
): Promise<Undone> {
  const begun = await begin(document, id);
  if (!("asker" in begun)) return begun;
  return { bookmark: await bookmark(begun, id, want, times, press) };
}

/**
 * The work `id` as pixiv says it is now: bookmarked or not, and its artist;
 * not bookmarked where pixiv is signed out, which is not asked; null where
 * pixiv says nothing.
 */
export async function stateOf(
  document: Document,
  id: string,
): Promise<{ bookmarked: boolean; artist: string | null } | null> {
  const page = pageData(document);
  if (!page) return null;
  if (!page.signedIn) return { bookmarked: false, artist: null };
  const work = await readWork(askerOf(page, document.location.origin), id);
  return work ? { bookmarked: !!work.bookmark, artist: work.userName || null } : null;
}
