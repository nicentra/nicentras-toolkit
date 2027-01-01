// Shoko nHanced in a page of one of the sites (#129): it says what the page is
// about, and draws nothing. Each page says it once as it is opened, and again
// where it goes on by itself without a load, which AniList does, and which the
// two hosts may: whatever of what it says is another then.
import { answerBackground, readPage, sayPage } from "../pages";
import { type Page, subjectOf } from "../sites";

/** How long the page may still change before it is looked at again, in ms. */
export const SETTLE = 250;

/** Say what the page is from now on. Gives back what stops it. */
export function start(): () => void {
  /** What was said last, and whether that was about a series. */
  let said = "";
  let wasAbout = false;

  const say = (page: Page) => {
    said = JSON.stringify(page);
    const isAbout = subjectOf(page) !== null;
    // A page about no series says so only where it was about one before, so
    // that the icon says nothing of it any more.
    if (isAbout || wasAbout) sayPage(page);
    wasAbout = isAbout;
  };

  let waiting: ReturnType<typeof setTimeout> | undefined;
  const settle = () => {
    waiting ??= setTimeout(() => {
      waiting = undefined;
      const page = readPage(document);
      if (JSON.stringify(page) !== said) say(page);
    }, SETTLE);
  };
  // A page that "Back" shows as it was says nothing anew, and Firefox has
  // taken away meanwhile what the icon said of it.
  const shown = (event: PageTransitionEvent) => {
    if (event.persisted) say(readPage(document));
  };

  answerBackground();
  say(readPage(document));
  // A page that goes on writes its address anew, which says nothing to a
  // content script, and draws itself anew, which does.
  const changes = new MutationObserver(settle);
  changes.observe(document, { childList: true, characterData: true, subtree: true });
  window.addEventListener("popstate", settle);
  window.addEventListener("pageshow", shown);
  return () => {
    clearTimeout(waiting);
    changes.disconnect();
    window.removeEventListener("popstate", settle);
    window.removeEventListener("pageshow", shown);
  };
}
