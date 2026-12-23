// Everything the tool reads of pixiv's page, in one place, so that a page
// that turns out otherwise is put right here in a few lines. The work's and
// the artist's state is pixiv's data (`api.ts`), never the page's words, so
// that pixiv in Japanese is no different.
//
// Seen of an artwork's page, signed out (2026-12-22, `pixiv-real/` of #76's
// brief): a Next.js page, with `__NEXT_DATA__` holding `isLoggedIn`, and the
// page's token (`api.token`) in `serverSerializedPreloadedState`; the heart
// (`button.gtm-main-bookmark`) in a `section` beside the share menu and
// Like, each in a `div` of its own; the artist's block with their link
// (`a[data-gtm-value="<userId>"]`) and Follow
// (`button[data-click-label="follow"]`).
//
// Read in pixiv's code (#80's brief, `pixiv-bundle/`), signed in, not seen:
// - The heart of the work a page is of is a button where the work is not
//   bookmarked, and a link to the bookmark's edit page where it is
//   (`/bookmark_add.php?type=illust&illust_id=<id>`), without the class
//   `gtm-main-bookmark`. A click on it goes there; it takes nothing back.
// - Follow is pixiv's charcoal button with `data-gtm-user-id="<userId>"`,
//   `data-variant="Default"` where the artist is followed and "Primary"
//   where not, and `disabled` while pixiv does not know yet, or is following.
//   A click on it unfollows an artist followed.
import { workOfPath } from "../link";

/** What the tool reads of `__NEXT_DATA__`: whether pixiv is signed in, its token and its account. */
export type PageData = { signedIn: boolean; token: string; self: string | null };

/**
 * What the page says of itself in `__NEXT_DATA__`, which Next.js leaves in
 * the page as it was first loaded, while pixiv goes from page to page
 * without a load: its token stays good. Null where it has none.
 */
export function pageData(document: Document): PageData | null {
  type NextData = {
    props?: {
      pageProps?: {
        isLoggedIn?: unknown;
        gaUserData?: { userId?: unknown };
        serverSerializedPreloadedState?: unknown;
      };
    };
  };
  let page: NonNullable<NextData["props"]>["pageProps"];
  try {
    const data = JSON.parse(
      document.getElementById("__NEXT_DATA__")?.textContent ?? "null",
    ) as NextData | null;
    page = data?.props?.pageProps;
  } catch {
    return null;
  }
  if (!page || typeof page !== "object") return null;
  let token = "";
  try {
    const state = JSON.parse(
      typeof page.serverSerializedPreloadedState === "string"
        ? page.serverSerializedPreloadedState
        : "{}",
    ) as { api?: { token?: unknown } };
    token = typeof state.api?.token === "string" ? state.api.token : "";
  } catch {
    token = "";
  }
  const self = page.gaUserData?.userId;
  return {
    signedIn: page.isLoggedIn === true,
    token,
    self:
      (typeof self === "string" || typeof self === "number") && String(self) !== ""
        ? String(self)
        : null,
  };
}

/** The work the page shows, by its address: `/artworks/<id>`, under a language too. */
export function shownWork(location: Location): string | null {
  return workOfPath(location.pathname);
}

/** The heart of the work `id`, as pixiv draws it, bookmarked or not. */
export function heartOf(root: ParentNode, id: string): HTMLElement | null {
  const button = root.querySelector<HTMLElement>("button.gtm-main-bookmark");
  if (button) return button;
  // Bookmarked: a link to the bookmark's edit page, of this work and no other.
  for (const link of root.querySelectorAll<HTMLAnchorElement>(
    'a[href*="bookmark_add.php"]',
  )) {
    try {
      const url = new URL(link.getAttribute("href") ?? "", "https://www.pixiv.net");
      if (url.searchParams.get("illust_id") === id) return link;
    } catch {
      // No address: no heart.
    }
  }
  return null;
}

/** Whether the heart is drawn as pixiv draws a bookmarked work's: a link, not a button. */
export const heartIsFull = (heart: Element): boolean => heart.tagName === "A";

/**
 * The block of the heart that the bar lays out: the child of its `section`
 * that holds it, else the heart itself.
 */
export function blockOf(heart: Element): HTMLElement | null {
  const bar = heart.closest("section");
  let block: Element | null = heart;
  while (bar && block && block.parentElement !== bar) block = block.parentElement;
  const found = bar && block ? block : heart;
  return found instanceof HTMLElement ? found : null;
}

/**
 * How pixiv draws the heart: the classes of its block and of itself, but
 * those of pixiv's analytics (`gtm-…`), which would count the tool's
 * clicks as its own; and its colour.
 */
export type Look = { block: string; button: string; colour: string };

export function lookOf(heart: HTMLElement): Look {
  const block = blockOf(heart);
  const own = (element: Element | null) =>
    [...(element?.classList ?? [])]
      .filter((name) => !name.startsWith("gtm-"))
      .join(" ");
  return {
    block: block === heart ? "" : own(block),
    button: own(heart),
    colour: getComputedStyle(heart).color,
  };
}

/**
 * The artist's Follow button: pixiv's, of their id (`data-gtm-user-id`),
 * else the one beside their link (`a[data-gtm-value]`), as signed out.
 */
export function followButtonOf(
  root: ParentNode,
  userId: string,
): HTMLButtonElement | null {
  for (const button of root.querySelectorAll<HTMLButtonElement>(
    'button[data-click-label="follow"]',
  )) {
    if (button.getAttribute("data-gtm-user-id") === userId) return button;
  }
  const link = [...root.querySelectorAll("a[data-gtm-value]")].find(
    (element) => element.getAttribute("data-gtm-value") === userId,
  );
  for (let block = link?.parentElement; block; block = block.parentElement) {
    const button = block.querySelector<HTMLButtonElement>(
      'button[data-click-label="follow"]',
    );
    if (button) return button;
  }
  return null;
}

/**
 * Whether a click on Follow would follow: pixiv knows the artist is not
 * followed, and is not busy. A click where pixiv says the artist is followed
 * (`data-variant="Default"`) would unfollow them: it is never made.
 */
export function followsOnClick(button: HTMLButtonElement): boolean {
  return !button.disabled && button.getAttribute("data-variant") !== "Default";
}
