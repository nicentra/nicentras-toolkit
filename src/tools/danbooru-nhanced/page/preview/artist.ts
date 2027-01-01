// An artist as Danbooru's API tells of them, and the rules of the preview's
// card of them (#110): which of the addresses Danbooru keeps are one account,
// what each is called, and in which order they are shown.

/** The fields the card asks for (`only=`). */
export const ARTIST_FIELDS =
  "id,name,other_names,is_deleted,is_banned,tag[post_count],urls[url,is_active]";

/** An artist's entry on Danbooru, with what the card shows of it. */
export type Artist = {
  /** As their tag is written, with `_`. */
  name: string;
  otherNames: string[];
  isDeleted: boolean;
  isBanned: boolean;
  /** How many posts have their tag, where the answer says. */
  postCount: number | null;
  urls: ArtistUrl[];
};

export type ArtistUrl = { url: string; isActive: boolean };

/** A name of Danbooru's as it is read: its `_` as spaces. */
export const spaced = (name: string) => name.replace(/_/g, " ");

const objectOf = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;

/** The artists the API answered, passing over what is none; null where the answer is no list. */
export function readArtists(value: unknown): Artist[] | null {
  if (!Array.isArray(value)) return null;
  return value.flatMap((item: unknown) => {
    const artist = objectOf(item);
    if (!artist || typeof artist.name !== "string" || !artist.name) return [];
    const count = objectOf(artist.tag)?.post_count;
    return {
      name: artist.name,
      otherNames: (Array.isArray(artist.other_names)
        ? (artist.other_names as unknown[])
        : []
      ).filter((name): name is string => typeof name === "string" && name !== ""),
      isDeleted: artist.is_deleted === true,
      isBanned: artist.is_banned === true,
      postCount: typeof count === "number" ? count : null,
      urls: (Array.isArray(artist.urls) ? (artist.urls as unknown[]) : []).flatMap(
        (entry) => {
          const url = objectOf(entry);
          return typeof url?.url === "string"
            ? { url: url.url, isActive: url.is_active !== false }
            : [];
        },
      ),
    };
  });
}

/** The artist's other names as they are read, each once, without the one the card is headed with. */
export function otherNamesOf(artist: Artist): string[] {
  const own = spaced(artist.name).trim().toLowerCase();
  const names = new Map(
    artist.otherNames
      .map((name) => spaced(name).trim())
      .map((name) => [name.toLowerCase(), name]),
  );
  names.delete(own);
  return [...names.values()];
}

/** An account of the artist's, or a page of theirs: one line of the card. */
export type Account = {
  /** The site's name, or its host where it has none here. */
  site: string;
  /** What the account is called there. */
  name: string;
  /** Its address, `http:` or `https:`. */
  url: string;
  isActive: boolean;
};

/**
 * What an address says of an account: its name there, or only its number.
 * `key` is the same for two addresses of one account.
 */
type Named = { by: "name" | "number" | "page"; name: string; key: string };

const byName = (name: string, prefix = ""): Named => ({
  by: "name",
  name: `${prefix}${name}`,
  key: name.toLowerCase(),
});
const byNumber = (number: string): Named => ({
  by: "number",
  name: `ID ${number}`,
  key: `#${number}`,
});

/** Text of an address as it is read, where its escapes are right. */
function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

const hostOf = (url: URL) => url.hostname.replace(/^www\./, "");

/** The page of an address below its host, as it is read: "gallery", "members?id=5". */
const pageOf = (url: URL) =>
  decoded(`${url.pathname.replace(/^\/|\/$/g, "")}${url.search}`);

/** What an account of Twitter's is known by. */
function onTwitter(url: URL): Named | null {
  const number =
    url.pathname.match(/^\/i\/user\/(\d+)\/?$/)?.[1] ??
    (url.pathname === "/intent/user" ? url.searchParams.get("user_id") : null);
  if (number) return byNumber(number);
  const name = url.pathname.match(/^\/@?(\w+)\/?$/)?.[1];
  return name ? byName(name, "@") : null;
}

/** What an account of pixiv's is known by. Its `stacc` has a name, its page a number. */
function onPixiv(url: URL): Named | null {
  const number =
    url.pathname.match(/^\/(?:[a-z]{2}\/)?(?:users|u)\/(\d+)(?:\/|$)/)?.[1] ??
    (url.pathname === "/member.php" ? url.searchParams.get("id") : null);
  if (number) return byNumber(number);
  const name = url.pathname.match(/^\/stacc\/([\w-]+)\/?$/)?.[1];
  return name ? byName(name) : null;
}

/** What an account of Fanbox's is known by: its name there, or its number on pixiv. */
function onFanbox(url: URL): Named | null {
  const number = url.pathname.match(/^\/fanbox\/(?:creator|member)\/(\d+)/)?.[1];
  if (number) return byNumber(number);
  const name =
    url.pathname.match(/^\/@([\w-]+)/)?.[1] ??
    hostOf(url).match(/^([\w-]+)\.fanbox\.cc$/)?.[1];
  return name ? byName(name) : null;
}

/** What stands before an account's name in the addresses of some sites. */
const BEFORE_NAME = new Set(
  "a accounts blog c channel community cw en fanclubs i id illust ja mylist n p portfolio profile u uid user users view web".split(
    " ",
  ),
);

/**
 * What an account of any other site with a name here is known by: the
 * host's first part, where its accounts have a host each (`ownHosts`), or
 * the first part of the path that is no "user/".
 */
const elsewhere =
  ({ domain, ownHosts = false }: Other) =>
  (url: URL): Named | null => {
    const page = pageOf(url);
    const own = ownHosts ? hostOf(url).slice(0, -domain.length - 1) : "";
    if (own) {
      const name = page ? `${own}/${page}` : own;
      return { by: "page", name, key: name };
    }
    const number = url.searchParams.get("id");
    if (number && /^\d+$/.test(number)) return byNumber(number);
    const name = decoded(url.pathname)
      .split("/")
      .find((part) => part && !BEFORE_NAME.has(part));
    if (url.search || !name) return null;
    return {
      by: "page",
      name: /^\d+$/.test(name) ? byNumber(name).name : name,
      key: page,
    };
  };

type Site = { name: string; known: (url: URL) => Named | null };

/** The sites shown first, in this order, whatever the others are called. */
const FIRST = ["Twitter", "pixiv", "Fanbox"];

/** A site with a name of its own here. */
type Other = {
  domain: string;
  name: string;
  /** Whether each account has a host of its own below the domain. */
  ownHosts?: boolean;
};

const OTHERS: readonly Other[] = [
  { domain: "artstation.com", name: "ArtStation", ownHosts: true },
  { domain: "bilibili.com", name: "Bilibili" },
  { domain: "booth.pm", name: "Booth", ownHosts: true },
  { domain: "bsky.app", name: "Bluesky" },
  { domain: "carrd.co", name: "Carrd", ownHosts: true },
  { domain: "deviantart.com", name: "DeviantArt", ownHosts: true },
  { domain: "facebook.com", name: "Facebook" },
  { domain: "fantia.jp", name: "Fantia" },
  { domain: "gumroad.com", name: "Gumroad", ownHosts: true },
  { domain: "instagram.com", name: "Instagram" },
  { domain: "ko-fi.com", name: "Ko-fi" },
  { domain: "linktr.ee", name: "Linktree" },
  { domain: "lofter.com", name: "Lofter", ownHosts: true },
  { domain: "misskey.io", name: "Misskey" },
  { domain: "newgrounds.com", name: "Newgrounds", ownHosts: true },
  { domain: "nicovideo.jp", name: "Niconico" },
  { domain: "nijie.info", name: "Nijie" },
  { domain: "patreon.com", name: "Patreon" },
  { domain: "pawoo.net", name: "Pawoo" },
  { domain: "piapro.jp", name: "Piapro" },
  { domain: "poipiku.com", name: "Poipiku" },
  { domain: "skeb.jp", name: "Skeb" },
  { domain: "sketch.pixiv.net", name: "pixiv Sketch" },
  { domain: "threads.com", name: "Threads" },
  { domain: "tumblr.com", name: "Tumblr", ownHosts: true },
  { domain: "twitch.tv", name: "Twitch" },
  { domain: "weibo.com", name: "Weibo" },
  { domain: "xfolio.jp", name: "Xfolio" },
  { domain: "youtube.com", name: "YouTube" },
];

/** The site an address is of, where it has a name here. */
function siteOf(url: URL): Site | null {
  const host = hostOf(url);
  if (/^(mobile\.)?(x|twitter)\.com$/.test(host))
    return { name: "Twitter", known: onTwitter };
  if (host === "fanbox.cc" || host.endsWith(".fanbox.cc"))
    return { name: "Fanbox", known: onFanbox };
  if (host === "pixiv.net")
    return url.pathname.startsWith("/fanbox/")
      ? { name: "Fanbox", known: onFanbox }
      : { name: "pixiv", known: onPixiv };
  const other = OTHERS.find(
    ({ domain }) => host === domain || host.endsWith(`.${domain}`),
  );
  return other ? { name: other.name, known: elsewhere(other) } : null;
}

type Read = Account & { by: Named["by"]; key: string };

/** What an address is an account of; null where it is no address of the web. */
function read({ url: written, isActive }: ArtistUrl): Read | null {
  let url: URL;
  try {
    url = new URL(written.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const site = siteOf(url);
  const page = pageOf(url);
  const named: Named = site?.known(url) ?? {
    by: "page",
    name: page || "Home page",
    key: `${hostOf(url)}/${page}`,
  };
  return { site: site?.name ?? hostOf(url), url: url.href, isActive, ...named };
}

/**
 * The accounts told once. Two addresses are one account where they say the
 * same name or number; and where a site has one that says a name alone and
 * one that says a number alone, of those open or of those closed, they are
 * the two addresses Danbooru keeps of one. With more of either, which
 * belongs to which cannot be told, and all are shown.
 */
function once(accounts: readonly Read[]): Read[] {
  const same = new Map<string, Read>();
  // The open ones first, so that an account that is open and closed is open.
  for (const account of accounts.toSorted(
    (a, b) => Number(b.isActive) - Number(a.isActive),
  )) {
    const key = JSON.stringify([account.site, account.key]);
    if (!same.has(key)) same.set(key, account);
  }
  const all = [...same.values()];
  return all.flatMap((account) => {
    if (account.by === "page" || !FIRST.includes(account.site)) return account;
    const alike = all.filter(
      (other) => other.site === account.site && other.isActive === account.isActive,
    );
    const names = alike.filter(({ by }) => by === "name");
    const numbers = alike.filter(({ by }) => by === "number");
    const [number] = numbers;
    if (names.length !== 1 || numbers.length !== 1 || !number) return account;
    if (account.by === "number") return [];
    // pixiv's `stacc` says the name, but the artist's page is the number's.
    return account.site === "pixiv" ? { ...account, url: number.url } : account;
  });
}

/**
 * The artist's accounts and pages as the card lists them: each account once,
 * Twitter, pixiv and Fanbox first, then the others by the name of their site,
 * and those that are closed last, in the same order.
 */
export function accountsOf(urls: readonly ArtistUrl[]): Account[] {
  const place = (site: string) => {
    const at = FIRST.indexOf(site);
    return at === -1 ? FIRST.length : at;
  };
  return once(urls.flatMap((url) => read(url) ?? []))
    .toSorted(
      (a, b) =>
        Number(b.isActive) - Number(a.isActive) ||
        place(a.site) - place(b.site) ||
        a.site.localeCompare(b.site, "en", { sensitivity: "base" }) ||
        a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
    )
    .map(({ site, name, url, isActive }) => ({ site, name, url, isActive }));
}
