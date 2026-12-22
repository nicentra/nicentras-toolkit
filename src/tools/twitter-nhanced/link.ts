// The link of a post that is copied: the post's own address on X, or the same
// post on a host that Discord shows with the post's pictures and videos.

/** The hosts a post's link may be copied on, in the order the options page offers them. */
export const LINK_HOSTS = ["x.com", "fixupx.com", "fixvx.com"] as const;

export type LinkHost = (typeof LINK_HOSTS)[number];

/** Whether `value` is one of the hosts a link is copied on. */
export const isLinkHost = (value: unknown): value is LinkHost =>
  LINK_HOSTS.some((host) => host === value);

/** A screen name, as X takes one: up to 15 letters, digits and underscores. */
export const isScreenName = (value: unknown): value is string =>
  typeof value === "string" && /^\w{1,15}$/.test(value);

/** A post's id: its digits, as X writes them. */
export const isStatusId = (value: unknown): value is string =>
  typeof value === "string" && /^\d{1,25}$/.test(value);

/** A post, as its address names it: who posted it, where the address says, and its id. */
export type StatusRef = { user: string | null; id: string };

/**
 * The link copied of a post: `https://<host>/<user>/status/<id>`, or
 * `https://<host>/i/status/<id>` where nothing says who posted it, which X
 * sends on to the post's own address.
 */
export function postLink(host: LinkHost, { user, id }: StatusRef): string {
  return `https://${host}/${user ?? "i"}/status/${id}`;
}

/**
 * The post a path of X names, `/<user>/status/<id>` and nothing after it:
 * not a picture of it (`/photo/1`) or another page of it. Null where it
 * names none.
 */
export function statusOfPath(path: string): StatusRef | null {
  const match = /^\/(\w{1,15})\/status\/(\d{1,25})\/?$/.exec(path);
  if (!match?.[1] || !match[2] || match[1] === "i") return null;
  return { user: match[1], id: match[2] };
}
