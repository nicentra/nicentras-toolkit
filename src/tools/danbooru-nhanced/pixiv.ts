// Sharing a post's source on pixiv (#76), from the background script: the
// work's page opened in the background script's hidden tab
// (`inHiddenTab`), which is in Firefox's default cookie store, whose pixiv
// the owner is signed in to; and a script run in it once it has loaded
// (`onPixiv`), that bookmarks the work, or takes the bookmark back, and
// follows its artist.
//
// What pixiv's page is was seen signed out (2026-12-22): `__NEXT_DATA__`
// with `isLoggedIn` and, in `serverSerializedPreloadedState`, the page's
// token (`api.token`); `/ajax/illust/<id>` with the work's `userId`,
// `userName` and `bookmarkData`; the Follow button
// (`button[data-click-label="follow"]`, "Follow") beside the artist's link
// (`a[data-gtm-value="<userId>"]`). What pixiv's own code sends, read from
// it: a bookmark is `POST /ajax/illusts/bookmarks/add` (JSON), its removal
// `POST /ajax/illusts/bookmarks/delete` (a form), each with the token as
// `x-csrf-token`. Signed in, `bookmarkData` of a work bookmarked, and the
// button of an artist followed ("Following"), are derived, not seen.
//
// The script's `fetch` is a content script's, which sends the site's
// cookies and its `Origin`, as the page's own does (measured on Danbooru,
// #46). A follow may carry the page's reCAPTCHA token, which only the
// page's own code has: it is a click on the page's own Follow button, made
// only where it says "Follow", as nothing seen tells, signed in, whether the
// artist is followed.
import { browser } from "wxt/browser";
import { inHiddenTab, type Turn } from "@/background/hidden-tab";

/** What came of a step on pixiv. */
export type PixivOutcome =
  /** Done now. */
  | "done"
  /** So already: bookmarked, or (taking it back) not bookmarked; the artist followed. */
  | "already"
  /** Not asked for. */
  | "off"
  /** pixiv's control for it was not there. */
  | "missing"
  /** pixiv did not answer, or the page did not change, in time. */
  | "slow"
  /** pixiv answered that it did not do it. */
  | "refused"
  /** The Follow button said neither "Follow" nor "Following": left alone. */
  | "unclear";

/** What came of it on pixiv's page. */
export type OnPixiv =
  /** The page is pixiv's, signed out. */
  | { signedOut: true }
  /** The page has no `__NEXT_DATA__` to read: not the work's page as it was seen. */
  | { unread: true }
  /** pixiv has no such work, or none it shows the account. */
  | { gone: true }
  | { bookmark: PixivOutcome; follow: PixivOutcome; artist: string | null };

/** What the script is asked, as `executeScript` hands it over: plain values. */
export type PixivAsk = {
  id: number;
  undo: boolean;
  follow: boolean;
  /** How long a step may take, and how often it is looked at, in ms. */
  step: number;
  look: number;
};

/**
 * What runs in the work's page. It is handed to the page as its source, so
 * it reaches nothing outside itself.
 */
export async function onPixiv(ask: PixivAsk): Promise<OnPixiv> {
  const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  type Work = {
    userId: string;
    userName: string;
    bookmarkData: { id: string } | null;
  };
  type NextData = {
    props?: {
      pageProps?: {
        isLoggedIn?: boolean;
        gaUserData?: { userId?: string | number };
        serverSerializedPreloadedState?: string;
      };
    };
  };

  let data: NextData | null = null;
  try {
    data = JSON.parse(
      document.getElementById("__NEXT_DATA__")?.textContent ?? "null",
    ) as NextData | null;
  } catch {
    data = null;
  }
  const page = data?.props?.pageProps;
  if (!page) return { unread: true };
  if (page.isLoggedIn !== true) return { signedOut: true };
  let token = "";
  try {
    const state = JSON.parse(page.serverSerializedPreloadedState ?? "{}") as {
      api?: { token?: unknown };
    };
    token = typeof state.api?.token === "string" ? state.api.token : "";
  } catch {
    token = "";
  }
  const self = page.gaUserData?.userId;
  const headers: Record<string, string> = { "x-csrf-token": token };
  // A content script's `fetch` is given whole addresses, as Danbooru's page asks.
  const at = (path: string) => new URL(path, location.origin);
  if (self !== undefined && self !== "") headers["x-user-id"] = String(self);

  /** The work as pixiv says it is now, or null where it has none. */
  const readWork = async (): Promise<Work | null> => {
    const response = await fetch(at(`/ajax/illust/${ask.id}`), {
      credentials: "same-origin",
      headers,
    });
    const answer = (await response.json()) as { error?: boolean; body?: Work };
    return !response.ok || answer.error || !answer.body ? null : answer.body;
  };
  /** Whether pixiv took a write: an answer without `error`. */
  const wrote = async (path: string, init: RequestInit): Promise<boolean> => {
    try {
      const response = await fetch(at(path), {
        method: "POST",
        credentials: "same-origin",
        ...init,
        headers: { ...headers, ...(init.headers as Record<string, string>) },
      });
      const answer = (await response.json()) as { error?: boolean };
      return response.ok && answer.error === false;
    } catch {
      return false;
    }
  };
  /** Whether the work's bookmark is as wanted, read again until it is or the time is up. */
  const bookmarked = async (want: boolean): Promise<boolean> => {
    const end = Date.now() + ask.step;
    for (;;) {
      const work = await readWork().catch(() => null);
      if (work && !!work.bookmarkData === want) return true;
      if (Date.now() >= end) return false;
      await pause(ask.look);
    }
  };

  let work: Work | null;
  try {
    work = await readWork();
  } catch {
    work = null;
  }
  if (!work) return { gone: true };
  const artist = work.userName || null;

  // The bookmark.
  let bookmark: PixivOutcome;
  if (!ask.undo) {
    if (work.bookmarkData) bookmark = "already";
    else if (
      !(await wrote("/ajax/illusts/bookmarks/add", {
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          illust_id: String(ask.id),
          restrict: 0,
          comment: "",
          tags: [],
        }),
      }))
    )
      bookmark = "refused";
    else bookmark = (await bookmarked(true)) ? "done" : "slow";
  } else if (!work.bookmarkData) bookmark = "already";
  else if (
    !(await wrote("/ajax/illusts/bookmarks/delete", {
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=utf-8" },
      body: new URLSearchParams({ bookmark_id: work.bookmarkData.id }).toString(),
    }))
  )
    bookmark = "refused";
  else bookmark = (await bookmarked(false)) ? "done" : "slow";

  if (ask.undo || !ask.follow) return { bookmark, follow: "off", artist };

  // The follow: the page's own button beside the artist's link.
  const userId = work.userId;
  const followButton = (): HTMLButtonElement | null => {
    const link = [...document.querySelectorAll("a[data-gtm-value]")].find(
      (element) => element.getAttribute("data-gtm-value") === userId,
    );
    for (let block = link?.parentElement; block; block = block.parentElement) {
      const button = block.querySelector<HTMLButtonElement>(
        'button[data-click-label="follow"]',
      );
      if (button) return button;
    }
    return null;
  };
  const says = (button: HTMLButtonElement | null) =>
    (button?.textContent ?? "").replace(/\s+/g, " ").trim();

  const first = followButton();
  if (!first) return { bookmark, follow: "missing", artist };
  if (says(first) === "Following") return { bookmark, follow: "already", artist };
  if (says(first) !== "Follow") return { bookmark, follow: "unclear", artist };
  // The page's code may not hold the button yet: it is clicked again, now and
  // then, while it still says "Follow". A follow asked twice is one follow.
  const end = Date.now() + ask.step;
  let clicked = 0;
  for (;;) {
    const button = followButton();
    if (button && says(button) !== "Follow")
      return { bookmark, follow: "done", artist };
    if (Date.now() >= end) return { bookmark, follow: "slow", artist };
    if (button && Date.now() >= clicked + 3_000) {
      button.click();
      clicked = Date.now();
    }
    await pause(ask.look);
  }
}

/**
 * How long the work's page may take to begin loading, then to load
 * (`load` each), and the script to answer, in ms; and how long the tab stays
 * on the page once the page's own Follow button was clicked (`settle`),
 * before it moves on or closes, so that the request it sends is not cut off.
 */
export type PixivTimes = {
  load: number;
  answer: number;
  every: number;
  step: number;
  settle: number;
};

export const PIXIV_TIMES: PixivTimes = {
  load: 30_000,
  answer: 45_000,
  every: 250,
  step: 10_000,
  settle: 3_000,
};

/** What came of it: the page's answer, or that the page did not load, or led elsewhere. */
export type PixivEnd = OnPixiv | { slow: true } | { elsewhere: true };

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The work's page on pixiv, which the tab opens. */
const ORIGIN = "https://www.pixiv.net";

/** The leave the script in the work's page needs: a host permission of the manifest. */
export const PIXIV_ORIGINS = [`${ORIGIN}/*`];

const isOnPixiv = (url: string | undefined) => {
  try {
    return !!url && new URL(url).origin === ORIGIN;
  } catch {
    return false;
  }
};

/** Whether `url` is the work `id`'s page: `/artworks/<id>`, in pixiv's English too (`/en/…`). */
export function isWorkPage(url: string, id: number): boolean {
  try {
    const { origin, pathname } = new URL(url);
    const match = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/artworks\/(\d+)\/?$/i.exec(pathname);
    return origin === ORIGIN && match?.[1] === String(id);
  } catch {
    return false;
  }
}

/**
 * Bookmark the work `id` on pixiv and follow its artist where `follow` says
 * so, or take the bookmark back (`undo`).
 */
export async function shareOnPixiv(
  id: number,
  { undo, follow }: { undo: boolean; follow: boolean },
  times: PixivTimes = PIXIV_TIMES,
  turn: Turn = {},
): Promise<PixivEnd> {
  const end = await inHiddenTab(
    `${ORIGIN}/artworks/${id}`,
    (tabId) => inWorkPage(tabId, { id, undo, follow }, times),
    {
      ...turn,
      arrived: (url) => isWorkPage(url, id),
      come: times.load,
      // The page shows the follow as its request goes: the tab stays on it
      // until that has had time to arrive.
      settle: (answered) =>
        "follow" in answered && answered.follow === "done" ? times.settle : 0,
      // A page that did not load, or whose script did not answer, may still be busy.
      keeps: (answered) => !("slow" in answered),
    },
  );
  return "value" in end ? end.value : { slow: true };
}

/**
 * Once the tab is loading the work's page: wait for it to load, then run the
 * script in it. A page that ends where the extension is not shown the
 * address (pixiv's sign-in, on another host), or on another site, is
 * elsewhere.
 */
async function inWorkPage(
  tabId: number,
  { id, undo, follow }: { id: number; undo: boolean; follow: boolean },
  times: PixivTimes,
): Promise<PixivEnd> {
  const end = Date.now() + times.load;
  for (;;) {
    let tab: { status?: string; url?: string } | undefined;
    try {
      tab = await browser.tabs.get(tabId);
    } catch {
      // The owner closed the tab.
      return { slow: true };
    }
    if (tab?.status === "complete") {
      if (!isOnPixiv(tab.url)) return { elsewhere: true };
      break;
    }
    if (Date.now() >= end) return { slow: true };
    await pause(times.every);
  }
  const ask: PixivAsk = { id, undo, follow, step: times.step, look: times.every };
  const ran = browser.scripting
    .executeScript({ target: { tabId }, func: onPixiv, args: [ask] })
    .then(
      ([result]): OnPixiv =>
        (result?.result as OnPixiv | undefined) ?? { unread: true },
    );
  return Promise.race([
    ran.catch((): PixivEnd => ({ unread: true })),
    pause(times.answer).then((): PixivEnd => ({ slow: true })),
  ]);
}
