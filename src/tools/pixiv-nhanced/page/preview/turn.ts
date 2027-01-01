// From page to page of a list, without leaving the preview: pixiv goes to
// its next page without a load where its own link is clicked, so the preview
// clicks it and waits for the new list. Measured on an artist's page
// (2027-01-01): the address changes after 0.8 s, the old list is still there
// for a moment, then none, and the new one after 2.9 s.
import { pageLink, pageOf, samePage, thumbnails, workOf } from "./list";

/** How long pixiv may take to show the page, and how often it is looked at, in ms. */
export type TurnTimes = { wait: number; look: number };

export const TURN_TIMES: TurnTimes = { wait: 15_000, look: 100 };

/**
 * Have pixiv go to the next page (1) or the previous one (−1), and give the
 * thumbnail to go on at: the new list's first work, or its last; of the works
 * that were not in the old list, as one that the newest works moved on to
 * the next page was seen already. Null where pixiv shows none in time, or
 * `signal` is aborted.
 */
export async function turnPage(
  step: 1 | -1,
  { signal, times = TURN_TIMES }: { signal: AbortSignal; times?: TurnTimes },
): Promise<HTMLAnchorElement | null> {
  const link = pageLink(step);
  if (!link) return null;
  const from = { pathname: document.location.pathname };
  const to = pageOf(document.location) + step;
  const before = new Set(thumbnails().map(workOf));
  link.click();

  const end = Date.now() + times.wait;
  let seen = "";
  while (Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, times.look));
    if (signal.aborted) return null;
    if (pageOf(document.location) !== to || !samePage(from, document.location))
      continue;
    const list = thumbnails();
    const fresh = list.filter((each) => !before.has(workOf(each)));
    // The same twice: pixiv is through with drawing it.
    const now = list.map(workOf).join();
    if (fresh.length && now === seen)
      return (step === 1 ? fresh[0] : fresh.at(-1)) ?? null;
    seen = now;
  }
  return null;
}
