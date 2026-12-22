// The link of an artwork that is copied: its own page on pixiv, or the same
// page on phixiv, which Discord shows with the artwork (phixiv's README: the
// domain of a pixiv link replaced, `https://www.phixiv.net/artworks/<id>`).
// And the artwork an address of pixiv's is of.

/** The hosts a work's link may be copied on, in the order the options page offers them. */
export const LINK_HOSTS = ["www.pixiv.net", "www.phixiv.net"] as const;

export type LinkHost = (typeof LINK_HOSTS)[number];

/** Whether `value` is one of the hosts a link is copied on. */
export const isLinkHost = (value: unknown): value is LinkHost =>
  LINK_HOSTS.some((host) => host === value);

/** A work's id: its digits, as pixiv writes them, and never 0. */
export const isWorkId = (value: unknown): value is string =>
  typeof value === "string" && /^[1-9]\d{0,15}$/.test(value);

/** The link copied of a work: `https://<host>/artworks/<id>`. */
export function workLink(host: LinkHost, id: string | number): string {
  return `https://${host}/artworks/${id}`;
}

/**
 * The work a path of pixiv's is the page of: `/artworks/<id>`, or the same
 * under a language (`/en/artworks/<id>`, and the others pixiv speaks, as
 * `/zh-tw/…` and `/es-419/…`). Null where it names none.
 */
export function workOfPath(path: string): string | null {
  const match = /^(?:\/[a-z]{2}(?:-[a-z\d]{2,3})?)?\/artworks\/(\d+)\/?$/.exec(path);
  return match?.[1] && isWorkId(match[1]) ? match[1] : null;
}
