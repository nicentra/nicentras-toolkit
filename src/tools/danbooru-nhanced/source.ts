// Where a post's source is, for sharing it from the preview (#76): a post on
// X, a work on pixiv (and which of its images, #107), or anything else, worked out from the post's `source`
// and `pixiv_id` alone, by every form Danbooru keeps them in (seen in the
// 200 newest posts, 2026-12-22). The page works it out to copy the link at
// once; the background script works it out again from Danbooru's own answer,
// as what the page says is not trusted.
import { type LinkHost as PixivLinkHost, workLink } from "../pixiv-nhanced/link";
import {
  isStatusId,
  type LinkHost as XLinkHost,
  postLink,
} from "../twitter-nhanced/link";
import { SITE } from "./site";

/**
 * Where a source is: a post on X (its poster, where the source names one), a
 * work on pixiv (with which of its images the post is, counted from 1, where
 * the source names one past the first), or elsewhere.
 */
export type SourceKind =
  | { kind: "x"; user: string | null; id: string }
  | { kind: "pixiv"; id: number; image?: number }
  | { kind: "other" };

/** The hosts of X a source is on: X's, and Twitter's on older posts. */
const X_HOSTS = new Set(["x.com", "twitter.com"]);

/**
 * A post's address on X: `/<user>/status/<id>`, `/i/status/<id>` and
 * `/i/web/status/<id>`, with what X adds for one of its pictures
 * (`/photo/1`) or a slash.
 */
const X_PATH =
  /^\/(?:(i)\/(?:web\/)?|(\w{1,15})\/)status\/(\d{1,25})(?:\/(?:photo|video)\/\d+)?\/?$/;

/** A file of one of a work's images on pixiv's picture server: `…/<id>_p<n>.<ext>`, `n` from 0. */
const PIXIV_FILE = /\/(\d+)_p(\d{1,4})\.\w+$/;

/**
 * Which image of the work `id` a source is, counted from 1, where it is a file
 * of pixiv's of that work and not of its first image.
 */
function imageOf(url: URL | null, id: number): { image?: number } {
  if (!url || !/(^|\.)pximg\.net$/.test(url.hostname)) return {};
  const [, work, page] = PIXIV_FILE.exec(url.pathname) ?? [];
  return work === String(id) && Number(page) > 0 ? { image: Number(page) + 1 } : {};
}

/** What a post's source is, from its `source` and its `pixiv_id`. */
export function sourceKind({
  source,
  pixiv_id,
}: {
  source?: string | null;
  pixiv_id?: number | null;
}): SourceKind {
  let url: URL | null = null;
  try {
    url = new URL((source ?? "").trim());
  } catch {
    url = null;
  }
  if (url && /^https?:$/.test(url.protocol) && X_HOSTS.has(url.hostname)) {
    const [, i, user, id] = X_PATH.exec(url.pathname) ?? [];
    if (id && isStatusId(id) && (i || user))
      return { kind: "x", user: user ?? null, id };
  }
  if (typeof pixiv_id === "number" && Number.isSafeInteger(pixiv_id) && pixiv_id > 0)
    return { kind: "pixiv", id: pixiv_id, ...imageOf(url, pixiv_id) };
  return { kind: "other" };
}

/** Where a share's link goes: Twitter nHanced's `linkHost` and Pixiv nHanced's. */
export type LinkHosts = { x: XLinkHost; pixiv: PixivLinkHost };

/** Whether a share follows: the poster, by Twitter nHanced's `follow`, and the artist, by Pixiv nHanced's. */
export type Follows = { x: boolean; pixiv: boolean };

/**
 * The link a share copies: the post on X at Twitter nHanced's `linkHost`,
 * the work on pixiv at Pixiv nHanced's, at the image of it the post is, or
 * else the source as the copy button copies it (`copied`).
 */
export function shareLink(kind: SourceKind, hosts: LinkHosts, copied: string): string {
  if (kind.kind === "x") return postLink(hosts.x, kind);
  if (kind.kind === "pixiv") return workLink(hosts.pixiv, kind.id, kind.image);
  return copied;
}

/**
 * Danbooru's search for the posts whose source is the post `id` on Twitter,
 * which Twitter nHanced's right-click menu opens (#100). It goes by the
 * post's number: Danbooru keeps the same kind of post at `x.com` and at
 * `twitter.com`, some with `/photo/1` behind, and a search by a whole address
 * finds only the one it names.
 */
export function searchOfXPost(id: string): string {
  const url = new URL("/posts", SITE);
  url.searchParams.set("tags", `source:*/status/${id}*`);
  return url.href;
}
