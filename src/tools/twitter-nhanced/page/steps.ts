// What sharing a post does on X, once its link is copied: it likes the post,
// reposts it and follows the poster, by clicking X's own controls in X's own
// page, as X's own shortcuts click them, so that X's page makes the requests
// as it makes the owner's. Every request of X's client carries a value that
// the client works out itself (`x-client-transaction-id`), which a request
// of the extension's own would lack: nothing else would do (#75).
//
// Each step looks first, so that nothing the owner did by hand is undone,
// then clicks, and waits for X to say that it is done (the
// testid of its button, the menu's item), for a bounded time. A step that did not happen says why,
// and the next steps still run. Nothing here needs a click of the owner's:
// Danbooru nHanced has the steps run on a post of a page the extension
// opened (#76).
import {
  buttonOf,
  followItem,
  isPressed,
  isSignedOut,
  menuOf,
  moreButtonOf,
  ownStatus,
  repostItem,
} from "./x";

/**
 * What came of a step: done now, so already (or, undoing, not so in the
 * first place), not asked for (`off`), or not done: X's control for it was
 * not found, or X did not answer in time.
 */
export type Outcome = "done" | "already" | "off" | "missing" | "slow";

/** What came of sharing a post: X signed out, or each step, and the poster's screen name. */
export type Shared =
  | { signedOut: true }
  | {
      signedOut: false;
      like: Outcome;
      repost: Outcome;
      follow: Outcome;
      /** The poster, as the "More" menu or the post's link names them. */
      name: string | null;
    };

/** What came of taking a share back: X signed out, or each step. */
export type Undone =
  | { signedOut: true }
  | { signedOut: false; like: Outcome; repost: Outcome };

/** A step that is begun, which the page says as it is. */
export type Step = "like" | "repost" | "follow";

/** What the steps work by: how long X may take, and who hears of each step as it begins. */
type Going = { times: Times; begins: (step: Step) => void };

/** How long X may take to say that a step is done, and how often it is looked at, in ms. */
export type Times = { step: number; look: number };

export const TIMES: Times = { step: 8_000, look: 50 };

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** What `look` sees once it sees anything, or null once `ms` are up. */
async function until<T>(
  look: () => T | null | undefined | false,
  ms: number,
  every: number,
): Promise<T | null> {
  const end = Date.now() + ms;
  for (;;) {
    const seen = look();
    if (seen) return seen;
    if (Date.now() >= end) return null;
    await pause(every);
  }
}

/** Press Escape in an element, which closes X's menus. */
function escape(element: Element): void {
  element.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }),
  );
}

/** Close a menu of X's: Escape, else its trigger again. */
async function closeMenu(trigger: HTMLElement, menu: HTMLElement, times: Times) {
  escape(menu);
  if (!(await until(() => !menuOf(trigger), 500, times.look))) trigger.click();
}

/** Like the post, or take the like back: X's like button, pressed or not. */
async function like(
  article: Element,
  want: boolean,
  { times, begins }: Going,
): Promise<Outcome> {
  const button = buttonOf(article, "like");
  if (!button) return "missing";
  if (isPressed(button) === want) return "already";
  begins("like");
  button.click();
  const done = await until(
    () => isPressed(buttonOf(article, "like")) === want,
    times.step,
    times.look,
  );
  return done ? "done" : "slow";
}

/** Repost the post, or take the repost back: X's repost button opens its menu, whose item does it. */
async function repost(
  article: Element,
  want: boolean,
  { times, begins }: Going,
): Promise<Outcome> {
  const button = buttonOf(article, "retweet");
  if (!button) return "missing";
  if (isPressed(button) === want) return "already";
  begins("repost");
  button.click();
  const menu = await until(() => menuOf(button), times.step, times.look);
  if (!menu) return "slow";
  const item = repostItem(menu, !want);
  if (!item) {
    await closeMenu(button, menu, times);
    return "missing";
  }
  item.click();
  const done = await until(
    () => isPressed(buttonOf(article, "retweet")) === want,
    times.step,
    times.look,
  );
  return done ? "done" : "slow";
}

/**
 * Follow the poster, from the post's "More" menu: its `Follow @<name>`, where
 * it has it; where it has `Unfollow @<name>`, the owner follows them already,
 * and the menu is closed again. After the click, the menu is opened again to
 * see that X says `Unfollow` now, and closed.
 */
async function follow(
  article: Element,
  { times, begins }: Going,
): Promise<{ outcome: Outcome; name: string | null }> {
  const more = moreButtonOf(article);
  if (!more) return { outcome: "missing", name: null };
  begins("follow");
  more.click();
  const menu = await until(() => menuOf(more), times.step, times.look);
  if (!menu) return { outcome: "slow", name: null };
  const found = followItem(menu);
  if (!found || found.follows) {
    await closeMenu(more, menu, times);
    return found
      ? { outcome: "already", name: found.name }
      : { outcome: "missing", name: null };
  }
  const { name } = found;
  found.item.click();
  const end = Date.now() + times.step;
  while (Date.now() < end) {
    await until(() => !menuOf(more), end - Date.now(), times.look);
    await pause(times.look * 4);
    more.click();
    const again = await until(() => menuOf(more), end - Date.now(), times.look);
    if (!again) break;
    const now = followItem(again);
    await closeMenu(more, again, times);
    if (now?.follows) return { outcome: "done", name };
  }
  return { outcome: "slow", name };
}

/**
 * Share the post `article` is: like it, repost it, and follow the poster
 * where `follows` says so, each where it is not so already. `begins` hears
 * of each step as it begins. Signed out, nothing is clicked.
 */
export async function share(
  article: Element,
  {
    follows,
    begins = () => undefined,
  }: { follows: boolean; begins?: (step: Step) => void },
  times: Times = TIMES,
): Promise<Shared> {
  if (isSignedOut(article.ownerDocument)) return { signedOut: true };
  const going = { times, begins };
  const liked = await like(article, true, going);
  const reposted = await repost(article, true, going);
  const followed = follows
    ? await follow(article, going)
    : { outcome: "off" as const, name: null };
  return {
    signedOut: false,
    like: liked,
    repost: reposted,
    follow: followed.outcome,
    name: followed.name ?? ownStatus(article)?.user ?? null,
  };
}

/**
 * Take a share of the post back: the like and the repost, where they are
 * there. The follow stays. `begins` hears of each step as it begins. Signed
 * out, nothing is clicked.
 */
export async function undo(
  article: Element,
  times: Times = TIMES,
  begins: (step: Step) => void = () => undefined,
): Promise<Undone> {
  if (isSignedOut(article.ownerDocument)) return { signedOut: true };
  const going = { times, begins };
  const liked = await like(article, false, going);
  return { signedOut: false, like: liked, repost: await repost(article, false, going) };
}
