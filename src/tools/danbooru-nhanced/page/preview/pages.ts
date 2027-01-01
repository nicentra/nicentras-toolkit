// From page to page, as the user script goes: at the end of a page the
// preview loads the next or the previous one, and hands over to it through
// the tab's `sessionStorage` (`dbx.pageTurn`), where the preview opens again
// at its first or its last post. How many pages a search has is asked once
// (`/counts/posts.json`), and kept for ten minutes in `sessionStorage` too.
// Both keys are the script's, in the page's own storage, as the script had
// them.
import { type Ask, api } from "./api";

/** Where a page turn is handed over to the next page. */
export const PAGE_TURN_KEY = "dbx.pageTurn";
/** A hand-over older than this is passed over: the page took too long, or was left. */
export const PAGE_TURN_MS = 60 * 1000;
/** How long a search's count of pages is kept. */
export const COUNT_CACHE_MS = 10 * 60 * 1000;

/** Where the preview opens on the page it turned to. */
export type TurnAt = "first" | "last";

/** The link of the paginator to the next page (1) or the previous (−1), if there is one. */
export function pageLink(step: number): string | null {
  return (
    document.querySelector<HTMLAnchorElement>(
      `.paginator a.paginator-${step > 0 ? "next" : "prev"}[href]`,
    )?.href ?? null
  );
}

/**
 * The page's number, from the paginator. Past page 1000 Danbooru goes on by
 * the posts' ids (`page=b123`), which have no number.
 */
export function currentPage(): number | null {
  const number = Number(
    document.querySelector(".paginator .paginator-current")?.textContent?.trim(),
  );
  return Number.isInteger(number) && number > 0 ? number : null;
}

/** The posts a page of the search lists, as its address or the account says. */
export function perPage(href = location.href): number {
  const params = new URL(href).searchParams;
  const tags = params.get("tags") ?? "";
  // An empty `limit=` says nothing, as an absent one.
  return (
    Number(
      params.get("limit") ||
        tags.match(/(?:^|\s)limit:(\d+)/i)?.[1] ||
        document.body.dataset.currentUserPerPage,
    ) || 20
  );
}

/** Where a search's count of pages is kept, by how many a page lists and the search. */
export const countKey = (per: number, tags: string) => `dbx.pageCount:${per}:${tags}`;

/** A count kept for `key` that is younger than ten minutes, if there is one. */
export function keptCount(key: string, now = Date.now()): number | null {
  let kept: unknown = null;
  try {
    kept = JSON.parse(sessionStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
  if (typeof kept !== "object" || kept === null) return null;
  const { pages, time } = kept as { pages?: unknown; time?: unknown };
  if (typeof pages !== "number" || typeof time !== "number") return null;
  return now - time < COUNT_CACHE_MS ? pages : null;
}

/** Keep a search's count of pages. Not keeping it only costs another count. */
function keepCount(key: string, pages: number, now = Date.now()) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ pages, time: now }));
  } catch {
    // Asked again next time.
  }
}

export type Pagination = {
  /** How many pages the search has, once it is known. */
  total: number | null;
  /** Find out how many pages the search has, once for the page. */
  loadTotal(): Promise<void>;
};

export function createPagination({ ask = api }: { ask?: Ask } = {}): Pagination {
  let request: Promise<void> | null = null;
  const pagination: Pagination = {
    total: null,
    loadTotal() {
      request ??= countPages(ask)
        .then((total) => {
          pagination.total = total;
        })
        .catch((error: unknown) =>
          console.warn("[Danbooru nHanced] Could not count pages", error),
        );
      return request;
    },
  };
  return pagination;
}

/** How many posts Danbooru counts for `tags`; null where it gives no number. */
export async function countPosts(ask: Ask, tags: string): Promise<number | null> {
  const data = (await ask("/counts/posts.json", { params: { tags } })) as {
    counts?: { posts?: unknown };
  } | null;
  const count = data?.counts?.posts;
  return typeof count === "number" && Number.isFinite(count) ? count : null;
}

/** How many pages the page's search has; null where that cannot be told. */
async function countPages(ask: Ask): Promise<number | null> {
  const current = currentPage();
  if (!current) return null;
  if (!pageLink(1)) return current;

  const tags = new URL(location.href).searchParams.get("tags") ?? "";
  const per = perPage();
  const key = countKey(per, tags);
  const kept = keptCount(key);
  if (kept !== null) return Math.max(current, kept);

  // Counting can take seconds for a broad search: it is kept for the search.
  const count = await countPosts(ask, tags);
  if (count === null) return null;
  const pages = Math.max(1, Math.ceil(count / per));
  keepCount(key, pages);
  return Math.max(current, pages);
}

/** Hand the preview over to the page at `url`, where it opens at `at`. */
export function handOff(url: string, at: TurnAt, now = Date.now()): void {
  try {
    sessionStorage.setItem(PAGE_TURN_KEY, JSON.stringify({ url, at, time: now }));
  } catch {
    // Without the tab's storage the next page opens without the preview.
  }
}

/**
 * Where the preview opens on this page, if the page before handed over to
 * it less than a minute ago, and to this page (its path and its `page`):
 * a hand-over is taken once, whatever it says.
 */
export function takeHandOff(href = location.href, now = Date.now()): TurnAt | null {
  let turn: unknown = null;
  try {
    turn = JSON.parse(sessionStorage.getItem(PAGE_TURN_KEY) ?? "null");
    sessionStorage.removeItem(PAGE_TURN_KEY);
  } catch {
    return null;
  }
  if (typeof turn !== "object" || turn === null) return null;
  const { url, at, time } = turn as { url?: unknown; at?: unknown; time?: unknown };
  if (typeof url !== "string" || typeof time !== "number") return null;
  if (at !== "first" && at !== "last") return null;
  if (now - time > PAGE_TURN_MS) return null;
  const here = new URL(href);
  let target: URL;
  try {
    target = new URL(url, here.origin);
  } catch {
    return null;
  }
  if (
    target.pathname !== here.pathname ||
    target.searchParams.get("page") !== here.searchParams.get("page")
  )
    return null;
  return at;
}
