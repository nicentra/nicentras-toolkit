// Everything the tool reads of X's page, in one place, so that a page that
// turns out otherwise is put right here in a few lines.
//
// Signed in, X serves the owner its classic client (React Native Web,
// `data-testid` markup), which the owner's own Firefox showed on a post's
// page (#75: `x-real/SIGNED-IN.md` of the brief, 2026-12-22). That is what
// this reads:
// - A post is `article[data-testid="tweet"]`; its bar of actions is its
//   `div[role="group"]`, each action a `div` holding its button:
//   `reply`, `retweet`, `like`, `bookmark` by `data-testid`, then "Share
//   post" (seen).
// - Where the bar's buttons stand was measured in the owner's pictures of a
//   timeline, of a post's own page and of the picture view, whose post and
//   replies are in a panel of about 350 pixels (#97). The actions with a
//   count stand in columns of one width, the bookmark's among them on a
//   post's own page; what comes after them, the group at the right end,
//   stands close together: Grok, the bookmark and "Share post" in a list,
//   "Share post" alone on a post's own page and in the panel's replies. That
//   the columns grow (`flex-grow`) and the group does not is inferred: from
//   that, and from the one class the actions' wrappers share on a post's page
//   (seen), which in the classic client is `flex: 1 1 0%`.
// - Its "More" menu opens from `button[data-testid="caret"]` (seen).
// - Its own link is `a[href="/<user>/status/<id>"]` holding its `<time>`; a
//   post it quotes is a `div[role="link"]` inside it (seen).
// - Liked, the like button's testid is `unlike`, and reposted the repost
//   button's `unretweet`; the repost menu's items are `retweetConfirm`
//   ("Repost") and `unretweetConfirm` ("Undo repost") beside "Quote"; the
//   "More" menu has `Follow @<name>` or `Unfollow @<name>`. That is the
//   classic client as it has long been, and the owner's next captures are
//   to confirm it.
// - The accent, the colour the account chose for its X, is under the tab of
//   the timeline that is shown and on "Show more" beside it: that was seen in
//   a picture of the owner's timeline (#97). Which elements have the colour,
//   and whether inline or by a class, was not: the tab's and the links' own
//   are read as the browser shows them, which holds for both.
//
// Signed out, X serves its new client instead, which has none of this, and
// says it is signed out: its signed-out script and its "Log in" link (seen
// on a post's page in an empty profile).
import { picturedIdOf, postIdOf, statusOfPath, type StatusRef } from "../link";
import { SITE } from "../site";

/** The elements of `article` of a selector, and none of a post inside it. */
function own<E extends Element>(article: Element, selector: string): E[] {
  return [...article.querySelectorAll<E>(selector)].filter(
    (element) => element.closest("article") === article,
  );
}

/**
 * Whether the page is X signed out: the new client's signed-out script or
 * its "Log in" link (seen), or the classic client's "Log in" button.
 */
export function isSignedOut(document: Document): boolean {
  return !!document.querySelector(
    [
      'script[src*="/entry-client-logged-out"]',
      'a[data-interaction="mobile-top-bar-log-in"]',
      '[data-testid="loginButton"]',
    ].join(", "),
  );
}

/** The posts in `root` that have a bar of actions. */
export function postsIn(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('article[data-testid="tweet"]')].filter(
    (article) => barOf(article),
  );
}

/** A post's bar of actions, where it has one. */
export function barOf(article: Element): HTMLElement | null {
  return (
    own<HTMLElement>(article, 'div[role="group"]').find((group) =>
      group.querySelector(
        '[data-testid="reply"], [data-testid="like"], [data-testid="unlike"]',
      ),
    ) ?? null
  );
}

/** The actions of the bar the tool presses or draws like. */
export type Action = "reply" | "like" | "retweet";

/** The testids of an action's button: as it is, and pressed (liked, reposted). */
const TESTIDS: Record<Action, [string, string | null]> = {
  reply: ["reply", null],
  like: ["like", "unlike"],
  retweet: ["retweet", "unretweet"],
};

/** The button of an action in a post's bar. */
export function buttonOf(article: Element, action: Action): HTMLElement | null {
  const bar = barOf(article);
  if (!bar) return null;
  const selector = TESTIDS[action]
    .filter(Boolean)
    .map((id) => `button[data-testid="${id}"]`)
    .join(", ");
  // The bar is the post's own: a post it quotes has none.
  return bar.querySelector<HTMLElement>(selector);
}

/** Whether X says an action's button is pressed: the post liked (`unlike`), or reposted (`unretweet`). */
export function isPressed(button: Element | null): boolean {
  const id = button?.getAttribute("data-testid");
  return !!id && Object.values(TESTIDS).some(([, pressed]) => pressed === id);
}

/**
 * The last of a bar's columns, which share the bar's width: what comes after
 * it is the group at the bar's right end. Where none of them grows, as in a
 * bar built otherwise than is known, it is the block of the like.
 */
export function lastColumnOf(bar: Element): HTMLElement | null {
  const blocks = [...bar.children].filter(
    (block): block is HTMLElement => block instanceof HTMLElement,
  );
  return (
    blocks.findLast((block) => Number(getComputedStyle(block).flexGrow) > 0) ??
    blocks.find((block) =>
      block.querySelector('[data-testid="like"], [data-testid="unlike"]'),
    ) ??
    null
  );
}

/**
 * How X draws a button of the bar, as its reply button is drawn, which is
 * never pressed: the classes of the button, and of what holds its icon, the
 * grey of that, and the icon's size where the page says it.
 */
export type Look = {
  button: string;
  face: string;
  colour: string;
  size: string | null;
};

export function lookOf(article: Element): Look | null {
  const reply = buttonOf(article, "reply");
  if (!reply) return null;
  const face = reply.querySelector<HTMLElement>('div[dir="ltr"]');
  const svg = reply.querySelector("svg");
  const width = svg ? getComputedStyle(svg).width : "";
  return {
    button: reply.className,
    face: face?.className ?? "",
    colour: face?.style.color ?? "",
    size: /^\d+(\.\d+)?px$/.test(width) && Number.parseFloat(width) > 0 ? width : null,
  };
}

/** The post's "More" button, which opens its menu. */
export function moreButtonOf(article: Element): HTMLElement | null {
  return own<HTMLElement>(article, 'button[data-testid="caret"]')[0] ?? null;
}

/** The menu a trigger has open: X draws one at a time, over the page. */
export function menuOf(trigger: Element): HTMLElement | null {
  if (trigger.getAttribute("aria-expanded") !== "true") return null;
  return (
    [...trigger.ownerDocument.querySelectorAll<HTMLElement>('[role="menu"]')].at(-1) ??
    null
  );
}

/**
 * The repost menu's item that reposts the post (`retweetConfirm`), or takes
 * the repost back (`unretweetConfirm`). Never "Quote".
 */
export function repostItem(menu: Element, undo: boolean): HTMLElement | null {
  return menu.querySelector<HTMLElement>(
    `[data-testid="${undo ? "unretweetConfirm" : "retweetConfirm"}"]`,
  );
}

/** What the "More" menu says of the poster: follow them, or they are followed already. */
export type FollowItem = { item: HTMLElement; follows: boolean; name: string };

/** An item's words. */
const wordsOf = (item: Element) => (item.textContent ?? "").replace(/\s+/g, " ").trim();

/**
 * The "More" menu's item of the poster: `Follow @<name>`, or `Unfollow
 * @<name>` where the owner follows them.
 */
export function followItem(menu: Element): FollowItem | null {
  for (const item of menu.querySelectorAll<HTMLElement>('[role="menuitem"]')) {
    const match = /^(Unfollow|Follow) @(\w{1,15})$/.exec(wordsOf(item));
    if (match?.[1] && match[2])
      return { item, follows: match[1] === "Unfollow", name: match[2] };
  }
  return null;
}

/** Whether an element is in a post that `article` quotes: a `div[role="link"]` in it. */
function inQuote(article: Element, element: Element): boolean {
  const quote = element.parentElement?.closest('div[role="link"]');
  return !!quote && article.contains(quote);
}

/**
 * The post's own address: its link that holds its time,
 * `/<user>/status/<id>`, and none of a post it quotes; else its first link
 * to a post outside what it quotes.
 */
export function ownStatus(article: Element): StatusRef | null {
  const links = own<HTMLAnchorElement>(article, "a[href]").flatMap((link) => {
    if (inQuote(article, link)) return [];
    let url: URL;
    try {
      url = new URL(link.getAttribute("href") ?? "", SITE);
    } catch {
      return [];
    }
    const status = url.origin === SITE ? statusOfPath(url.pathname) : null;
    return status ? [{ link, status }] : [];
  });
  const timed = links.find(({ link }) => link.querySelector("time"));
  return (timed ?? links[0])?.status ?? null;
}

/**
 * The id of the post a picture or a video belongs to, by where it stands on
 * the page (#100). Null where the page does not say.
 * - In a post: that post, which a retweet shows as it is, by its own time.
 * - In a post another quotes: the quoted one, where a link in it names it. Its
 *   time is no link (seen), and the links on its pictures are inferred. Never
 *   the post that quotes it.
 * - In no post: the one the address names, where that is a picture's
 *   (`/photo/1`), as in the picture view. That the view's picture is in no
 *   `article` is inferred, from a picture of it.
 */
export function postIdAt(element: Element): string | null {
  const article = element.closest("article");
  if (!article) return picturedIdOf(element.ownerDocument.URL);
  const quote = element.closest('div[role="link"]');
  if (!quote || !article.contains(quote)) return ownStatus(article)?.id ?? null;
  const named = new Set(
    [...quote.querySelectorAll("a[href]")].flatMap(
      (link) => postIdOf(new URL(link.getAttribute("href") ?? "", SITE).href) ?? [],
    ),
  );
  const [id, other] = named;
  return other ? null : (id ?? null);
}

/** The colours X has an account choose from: its blue, yellow, pink, purple, orange and green. */
export const ACCENTS = [
  "rgb(29, 155, 240)",
  "rgb(255, 212, 0)",
  "rgb(249, 24, 128)",
  "rgb(120, 86, 255)",
  "rgb(255, 122, 0)",
  "rgb(0, 186, 124)",
] as const;
export type Accent = (typeof ACCENTS)[number];

/** What showed the accent last, which is looked at first. */
let accented: Element | null = null;

/**
 * An element's own accent, where it has one: the line under the tab that is
 * shown is filled with it, and a link's words have it. Nothing in a post
 * counts, whose like and retweet have two of the colours for themselves.
 */
function accentIn(element: Element): Accent | null {
  if (!element.isConnected || element.closest("article")) return null;
  const { color, backgroundColor } = getComputedStyle(element);
  const shown = element.closest('[role="tab"]') ? backgroundColor : color;
  return ACCENTS.find((accent) => accent === shown) ?? null;
}

/**
 * The colour the account chose for its X, as the page shows it: under the tab
 * that is shown, else on a link's words, as on "Show more". Null where the
 * page shows none.
 */
export function accentOf(document: Document): Accent | null {
  const last = accented?.ownerDocument === document ? accentIn(accented) : null;
  if (last) return last;
  // A badge beside a name is an svg, and blue on every X: only words and lines are looked at.
  for (const element of document.querySelectorAll(
    '[role="tab"][aria-selected="true"] div, a[href], a[href] :is(div, span)',
  )) {
    const accent = accentIn(element);
    if (!accent) continue;
    accented = element;
    return accent;
  }
  return null;
}
