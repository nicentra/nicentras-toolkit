// What the tool asks of pixiv in its page, as pixiv's own code asks it (read
// in it, #80's brief): the content script's own `fetch` of pixiv's address,
// which sends pixiv's cookies and, with a write, pixiv's `Origin`, as the
// page's own does (CLAUDE.md, "Asking the site"). Every request carries the
// page's token as `x-csrf-token` and the account as `x-user-id`, as each of
// pixiv's does.
//
// - A work: `GET /ajax/illust/<id>`, its artist (`userId`, `userName`) and
//   its bookmark (`bookmarkData`, `{id, private}` or null).
// - An artist: `GET /ajax/user/<userId>`, whether the account follows them
//   (`isFollowed`), which pixiv's own Follow button asks.
// - A bookmark: `POST /ajax/illusts/bookmarks/add`, JSON, public
//   (`restrict: 0`), as a click on pixiv's heart bookmarks a work; taken
//   back with `POST /ajax/illusts/bookmarks/delete`, a form of its id.
import type { PageData } from "./pixiv";

/** A work, as pixiv gives it: its artist, and its bookmark where it has one. */
export type Work = {
  userId: string;
  userName: string;
  bookmark: string | null;
};

/** pixiv's answer: `{error, message, body}`. */
type Answer = { error?: unknown; body?: unknown };

/** How the tool asks pixiv: the page's token and account, and the page's own address. */
export type Asker = {
  /** pixiv's body of a GET, or null where pixiv gave none (an error, no answer). */
  get: (path: string) => Promise<unknown>;
  /** Whether pixiv took a write: an answer without an error. */
  post: (path: string, body: string, type: string) => Promise<boolean>;
};

export function askerOf(page: PageData, origin = location.origin): Asker {
  const headers: Record<string, string> = { "x-csrf-token": page.token };
  if (page.self) headers["x-user-id"] = page.self;
  // A content script's `fetch` is given whole addresses, as Danbooru's page asks.
  const at = (path: string) => new URL(path, origin);
  return {
    get: async (path) => {
      try {
        const response = await fetch(at(path), {
          credentials: "same-origin",
          headers,
          cache: "no-cache",
        });
        const answer = (await response.json()) as Answer;
        return response.ok && answer.error === false ? (answer.body ?? null) : null;
      } catch {
        return null;
      }
    },
    post: async (path, body, type) => {
      try {
        const response = await fetch(at(path), {
          method: "POST",
          credentials: "same-origin",
          headers: { ...headers, "Content-Type": type },
          body,
        });
        const answer = (await response.json()) as Answer;
        return response.ok && answer.error === false;
      } catch {
        return false;
      }
    },
  };
}

/** The work as pixiv gives it now, or null where it gives none. */
export async function readWork(asker: Asker, id: string): Promise<Work | null> {
  const body = (await asker.get(`/ajax/illust/${id}`)) as Record<
    string,
    unknown
  > | null;
  if (!body || typeof body !== "object") return null;
  const { userId, userName, bookmarkData } = body;
  if (typeof userId !== "string") return null;
  const bookmark =
    bookmarkData && typeof bookmarkData === "object" && "id" in bookmarkData
      ? String(bookmarkData.id)
      : null;
  return { userId, userName: typeof userName === "string" ? userName : "", bookmark };
}

/** Whether the account follows the artist `userId`, as pixiv says now; null where it says nothing. */
export async function readFollowed(
  asker: Asker,
  userId: string,
): Promise<boolean | null> {
  const body = (await asker.get(`/ajax/user/${userId}`)) as Record<
    string,
    unknown
  > | null;
  return body && typeof body.isFollowed === "boolean" ? body.isFollowed : null;
}

/** Bookmark the work `id`, publicly, as a click on pixiv's heart does. */
export function addBookmark(asker: Asker, id: string): Promise<boolean> {
  return asker.post(
    "/ajax/illusts/bookmarks/add",
    JSON.stringify({ illust_id: id, restrict: 0, comment: "", tags: [] }),
    "application/json; charset=utf-8",
  );
}

/** Take the bookmark `bookmark` back. */
export function deleteBookmark(asker: Asker, bookmark: string): Promise<boolean> {
  return asker.post(
    "/ajax/illusts/bookmarks/delete",
    new URLSearchParams({ bookmark_id: bookmark }).toString(),
    "application/x-www-form-urlencoded; charset=utf-8",
  );
}
