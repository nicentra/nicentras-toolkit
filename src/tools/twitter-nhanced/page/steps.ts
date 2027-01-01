// What sharing a post does on X, once its link is copied: it likes the post,
// reposts it and follows the poster, by clicking X's own controls in X's own
// page, as X's own shortcuts click them, so that X's page makes the requests
// as it makes the owner's. Every request of X's client carries a value that
// the client works out itself (`x-client-transaction-id`), which a request
// of the extension's own would lack: nothing else would do (#75).
//
// Each step looks first, so that nothing the owner did by hand is undone,
// then clicks, and waits for X to say that it is done (the
// testid of its button, the menu's item), for a bounded time: it hears of
// that as the page changes (`until`), not by a timer, which Firefox slows
// down in a page that is not shown (#99). The next step does not wait for the
// one before it to be done, only for its menu to be gone, as X has one open at
// a time. A step that did not happen says why,
// and the next steps still run. Nothing here needs a click of the owner's:
// Danbooru nHanced has the steps run on a post of a page the extension
// opened (#76).
import { until } from "@/page/until";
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

/** Who hears of each step: as it begins, and as X says that it is done. */
export type Hears = {
  begins?: (step: Step) => void;
  done?: (step: Step) => void;
};

/** What the steps work by: how long X may take, and who hears of each step. */
type Going = Required<Hears> & { times: Times };

/**
 * How long X may take to say that a step is done, and how long the "More"
 * menu is left open to say that the poster is followed before it is opened
 * anew (`look`), in ms.
 */
export type Times = { step: number; look: number };

export const TIMES: Times = { step: 8_000, look: 500 };

/** Press Escape in an element, which closes X's menus. */
function escape(element: Element): void {
  element.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }),
  );
}

/** Whether a trigger has no menu open, or is there no more: X may draw its button anew. */
const isClosed = (trigger: HTMLElement) => !trigger.isConnected || !menuOf(trigger);

/**
 * How long X may take to close a menu, before the next is opened or its trigger
 * is clicked, in ms: where the page is slowed down after all, its next frame
 * may be seconds away, and closes one menu and opens the other.
 */
const CLOSES = 500;

/** Close a menu of X's: Escape, else its trigger again. */
async function closeMenu(trigger: HTMLElement, menu: HTMLElement) {
  escape(menu);
  if (!(await until(() => isClosed(trigger), CLOSES))) trigger.click();
}

/** What came of a button of the bar that was pressed: done once X shows it as it is wanted. */
async function pressed(
  article: Element,
  step: "like" | "repost",
  want: boolean,
  { times, done }: Going,
): Promise<Outcome> {
  const action = step === "like" ? "like" : "retweet";
  const shown = () => isPressed(buttonOf(article, action)) === want;
  if (!(await until(shown, times.step))) return "slow";
  done(step);
  return "done";
}

/** Like the post, or take the like back: X's like button, pressed or not. */
async function like(article: Element, want: boolean, going: Going): Promise<Outcome> {
  const button = buttonOf(article, "like");
  if (!button) return "missing";
  if (isPressed(button) === want) return "already";
  going.begins("like");
  button.click();
  return pressed(article, "like", want, going);
}

/**
 * Repost the post, or take the repost back: X's repost button opens its menu,
 * whose item does it. It is through once that menu is gone, with what comes of
 * the repost, which X may still be at.
 */
async function repost(
  article: Element,
  want: boolean,
  going: Going,
): Promise<{ outcome: Promise<Outcome> | Outcome }> {
  const { times, begins } = going;
  const button = buttonOf(article, "retweet");
  if (!button) return { outcome: "missing" };
  if (isPressed(button) === want) return { outcome: "already" };
  begins("repost");
  button.click();
  const menu = await until(() => menuOf(button), times.step);
  if (!menu) return { outcome: "slow" };
  const item = repostItem(menu, !want);
  if (!item) {
    await closeMenu(button, menu);
    return { outcome: "missing" };
  }
  item.click();
  const outcome = pressed(article, "repost", want, going);
  await until(() => isClosed(button), CLOSES);
  return { outcome };
}

/**
 * Follow the poster, from the post's "More" menu: its `Follow @<name>`, where
 * it has it; where it has `Unfollow @<name>`, the owner follows them already,
 * and the menu is closed again. After the click, the menu is opened again to
 * see that X says `Unfollow` now, and closed: opened anew now and then while
 * it does not say so, as X may not turn the item of a menu that is open.
 */
async function follow(
  article: Element,
  { times, begins, done }: Going,
): Promise<{ outcome: Outcome; name: string | null }> {
  const more = moreButtonOf(article);
  if (!more) return { outcome: "missing", name: null };
  begins("follow");
  more.click();
  const menu = await until(() => menuOf(more), times.step);
  if (!menu) return { outcome: "slow", name: null };
  const found = followItem(menu);
  if (!found || found.follows) {
    await closeMenu(more, menu);
    return found
      ? { outcome: "already", name: found.name }
      : { outcome: "missing", name: null };
  }
  const { name } = found;
  found.item.click();
  const end = Date.now() + times.step;
  while (Date.now() < end) {
    await until(() => isClosed(more), Math.min(CLOSES, end - Date.now()));
    more.click();
    const again = await until(() => menuOf(more), end - Date.now());
    if (!again) break;
    const follows = await until(
      () => followItem(again)?.follows,
      Math.min(times.look, end - Date.now()),
    );
    await closeMenu(more, again);
    if (follows) {
      done("follow");
      return { outcome: "done", name };
    }
  }
  return { outcome: "slow", name };
}

/** What X's page does at once after a click, in a microtask, as its client draws what it changes. */
const drawn = () => Promise.resolve();

/** Who hears of the steps, with nobody where nobody does. */
const goingBy = (times: Times, { begins, done }: Hears): Going => ({
  times,
  begins: begins ?? (() => undefined),
  done: done ?? (() => undefined),
});

/**
 * Share the post `article` is: like it, repost it, and follow the poster
 * where `follows` says so, each where it is not so already. `begins` hears
 * of each step as it begins, and `done` as X says that it is done. Signed out,
 * nothing is clicked.
 */
export async function share(
  article: Element,
  { follows, ...hears }: { follows: boolean } & Hears,
  times: Times = TIMES,
): Promise<Shared> {
  if (isSignedOut(article.ownerDocument)) return { signedOut: true };
  const going = goingBy(times, hears);
  const liked = like(article, true, going);
  await drawn();
  const reposted = await repost(article, true, going);
  const followed = follows
    ? await follow(article, going)
    : { outcome: "off" as const, name: null };
  return {
    signedOut: false,
    like: await liked,
    repost: await reposted.outcome,
    follow: followed.outcome,
    name: followed.name ?? ownStatus(article)?.user ?? null,
  };
}

/**
 * Take a share of the post back: the like and the repost, where they are
 * there. The follow stays. `begins` hears of each step as it begins, and
 * `done` as X says that it is done. Signed out, nothing is clicked.
 */
export async function undo(
  article: Element,
  times: Times = TIMES,
  begins?: (step: Step) => void,
  done?: (step: Step) => void,
): Promise<Undone> {
  if (isSignedOut(article.ownerDocument)) return { signedOut: true };
  const going = goingBy(times, { begins, done });
  const liked = like(article, false, going);
  await drawn();
  const reposted = await repost(article, false, going);
  return {
    signedOut: false,
    like: await liked,
    repost: await reposted.outcome,
  };
}
