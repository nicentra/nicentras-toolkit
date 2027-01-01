// The stand-in X: a post's page and a list of posts, built after the markup
// of X's classic client, which X serves the owner signed in (#75:
// `x-real/SIGNED-IN.md` of the brief), with only what Twitter nHanced reads
// and what draws it, and made-up posts and accounts. The bar of a post in a
// list, and the accent the account chose, were seen in a picture of the
// owner's timeline alone (#97): where the buttons stand is measured there, and
// their markup is made up. Signed out, X serves its new client: the
// stand-in's signed-out page is a post of that, as it was seen in an empty
// profile.
//
// Its own script (`xScript`) does what X's page does on a click: it turns
// the like button into `unlike`, opens the repost menu and reposts from it,
// opens the "More" menu and follows from it; signed out, Like opens X's
// dialog instead. It writes down what was done through `report`. The unit
// tests run it in their document; the browser tests' stand-in serves it in
// the page, where it tells the server. It imports nothing, of Vitest or of
// anything: the browser tests' Node reads this file as it is, and `xScript`
// is put into the page as its own source.

/** A made-up post. */
export type XPost = {
  id: string;
  /** Its poster's screen name. */
  user: string;
  /** Its poster's name. */
  name: string;
  text: string;
  liked?: boolean;
  reposted?: boolean;
  /** A post it quotes. */
  quotes?: XPost;
  /** A post whose bar has no Grok in a list. */
  withoutGrok?: boolean;
  /** The counts its bar shows, as X writes them ("1.3K"), where they are not the stand-in's own few. */
  counts?: { reply: string; retweet: string; like: string; bookmark?: string };
  /** Its picture: in a link to it (`linked`), or in none (`alone`), as a video is. */
  picture?: "linked" | "alone";
  /** Who retweeted it into the list. */
  retweetedBy?: string;
};

/** The made-up posts of the stand-in. */
export const X_POSTS = {
  /** A post nobody has liked or reposted yet. */
  fresh: {
    id: "1870000000000000001",
    user: "made_up_artist",
    name: "Made-up Artist",
    text: "A drawing of a lighthouse, made up for the tests.",
  },
  /** A post that quotes another, of another poster. */
  quoting: {
    id: "1870000000000000002",
    user: "stand_in_poster",
    name: "Stand-in Poster",
    text: "Look at this one.",
    quotes: {
      id: "1870000000000000003",
      user: "quoted_artist",
      name: "Quoted Artist",
      text: "The quoted drawing.",
    },
  },
  /** A post the owner liked and reposted already, whose bar has no Grok in a list. */
  shared: {
    id: "1870000000000000004",
    user: "made_up_artist",
    name: "Made-up Artist",
    text: "A harbour at night, made up as well.",
    liked: true,
    reposted: true,
    withoutGrok: true,
  },
} as const satisfies Record<string, XPost>;

/**
 * The made-up posts of the picture view: the post whose picture is shown, and
 * the replies below it, with counts as long as in the owner's picture of it
 * (#97), which decide the room in the narrow panel.
 */
export const X_PICTURE = {
  post: {
    id: "1870000000000000005",
    user: "picture_artist",
    name: "Picture Artist",
    text: "A picture of a garden, made up for the tests.",
    counts: { reply: "2", retweet: "262", like: "1.3K", bookmark: "151" },
  },
  replies: [
    {
      id: "1870000000000000006",
      user: "reply_one",
      name: "First Reply",
      text: "What a garden.",
      counts: { reply: "", retweet: "", like: "1" },
      picture: "linked",
    },
    {
      id: "1870000000000000007",
      user: "reply_two",
      name: "Second Reply",
      text: "Made up, and liked a lot.",
      counts: { reply: "9", retweet: "367", like: "7.7K" },
    },
    {
      id: "1870000000000000008",
      user: "reply_three",
      name: "Third Reply",
      text: "Made up, and liked more than that.",
      counts: { reply: "489", retweet: "17.7K", like: "17.7K" },
    },
  ],
} as const satisfies { post: XPost; replies: readonly XPost[] };

/**
 * The made-up posts with pictures (#100): one, one retweeted, one whose
 * picture is in no link, and two that quote another with a picture, which is
 * in a link to it or in none. The list of them is at `/pictures`.
 */
export const X_PICTURED = {
  own: {
    id: "1870000000000000021",
    user: "made_up_artist",
    name: "Made-up Artist",
    text: "A picture of a bridge.",
    picture: "linked",
  },
  retweeted: {
    id: "1870000000000000022",
    user: "another_artist",
    name: "Another Artist",
    text: "A picture of a mill.",
    picture: "linked",
    retweetedBy: "stand_in_poster",
  },
  alone: {
    id: "1870000000000000023",
    user: "made_up_artist",
    name: "Made-up Artist",
    text: "A picture of a tram.",
    picture: "alone",
  },
  quoting: {
    id: "1870000000000000024",
    user: "stand_in_poster",
    name: "Stand-in Poster",
    text: "Look at this picture.",
    quotes: {
      id: "1870000000000000025",
      user: "quoted_artist",
      name: "Quoted Artist",
      text: "A picture of a ferry.",
      picture: "linked",
    },
  },
  quotingAlone: {
    id: "1870000000000000026",
    user: "stand_in_poster",
    name: "Stand-in Poster",
    text: "And at this one.",
    quotes: {
      id: "1870000000000000027",
      user: "quoted_artist",
      name: "Quoted Artist",
      text: "A picture of a kite.",
      picture: "alone",
    },
  },
} as const satisfies Record<string, XPost>;

/** What X's page did on a click: the action, and the post or the poster it was done to. */
export type XDone =
  | { action: "like" | "unlike" | "repost" | "unrepost" | "quote"; id: string }
  | { action: "follow" | "unfollow"; user: string };

export type XAction = XDone["action"];

/**
 * What X's page waits for before it shows something: a timer of no time, a
 * frame, a `ResizeObserver`'s first word, or the end of a transition. Firefox
 * slows each of them down in a page that is not shown.
 */
export type XWait = "timer" | "frame" | "resize" | "transition";

/** How the stand-in's page behaves. */
export type XBehaviour = {
  /** What it waits for, one after the other, before it draws a post and opens or closes a menu. */
  waits?: readonly XWait[];
  /** Whether it goes to another post without a load, as the browser's Back has it go. */
  goes?: boolean;
  /** How long X takes to answer a click, in ms. */
  after?: number;
  /** What X never answers, as a page whose request hangs. */
  never?: readonly XAction[];
  /** The posters the owner follows already. */
  following?: readonly string[];
};

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The grey of the bar's icons, as X writes it on each. */
const GREY = "rgb(113, 118, 123)";

/** X's own blue, the accent of an account that chose no other. */
const BLUE = "rgb(29, 155, 240)";

/** An icon of the bar, as the classic client draws one: its own path, made up here. */
const SHAPES: Record<string, string> = {
  reply: "M4 5h16v11H9l-5 4z",
  retweet: "M7 7h10v4l4-5-4-5v4H5v6h2zm10 10H7v-4l-4 5 4 5v-4h12v-6h-2z",
  like: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
  bookmark: "M6 3h12v18l-6-4-6 4z",
  grok: "M12 4a8 8 0 0 0-8 8c0 2 .8 4 2 5.3L17 6.2A8 8 0 0 0 12 4zm6.2 3L7 18.2A8 8 0 0 0 18.2 7z",
  share: "M12 3v12M7 8l5-5 5 5M5 13v7h14v-7",
  caret:
    "M5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
};

const icon = (shape: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" class="r-4qtqp9 r-yyyyoo r-dnmrzs r-bnwqim r-lrvibr r-m6rgpd r-50lct3 r-1srniue"><g><path d="${SHAPES[shape] ?? ""}"></path></g></svg>`;

/** A button of the bar, in its wrapper: its icon in grey, and its count. */
function action({
  testid,
  label,
  shape,
  count,
  colour = GREY,
  menu = false,
}: {
  testid: string;
  label: string;
  shape: string;
  count: number | string;
  colour?: string;
  menu?: boolean;
}): string {
  const opens = menu ? ' aria-haspopup="menu" aria-expanded="false"' : "";
  return `<div class="css-g5y9jx r-18u37iz r-1h0z5md r-13awgt0"><button data-testid="${testid}" aria-label="${label}"${opens} role="button" class="css-175oi2r r-1777fci r-bt1l66" type="button"><div dir="ltr" class="css-146c3p1 r-1awozwy r-6koalj" style="color: ${colour};"><div class="css-175oi2r r-xoduu5">${icon(shape)}</div><div class="css-175oi2r r-xoduu5 r-1udh08x"><span data-testid="app-text-transition-container"><span class="css-1jxf684">${count}</span></span></div></div></button></div>`;
}

/** A button of the bar without a count: Grok's, the bookmark's in a list, and "Share post". */
function plain(shape: string, label: string, { testid = "", last = false } = {}) {
  const id = testid ? ` data-testid="${testid}"` : "";
  const menu = last ? ' aria-haspopup="menu" aria-expanded="false"' : "";
  return `<div class="css-175oi2r r-18u37iz r-1h0z5md${last ? "" : " stand-in-apart"}"><button${id} aria-label="${label}"${menu} role="button" class="css-175oi2r r-1777fci r-bt1l66" type="button"><div dir="ltr" class="css-146c3p1 r-1awozwy r-6koalj" style="color: ${GREY};"><div class="css-175oi2r r-xoduu5">${icon(shape)}</div></div></button></div>`;
}

/** Where a post is drawn: on its own page, in a list, or in the picture view's panel as a reply. */
type Place = "page" | "list" | "panel";

/**
 * The bar of a post's actions, as the classic client draws it. On the post's
 * own page the bookmark has a column of its own, as the reply, the retweet
 * and the like have (seen). In a list, Grok, the bookmark and "Share post"
 * stand close together after the like's column, and a post may have no Grok
 * there; a reply in the picture view's panel has "Share post" alone after it
 * (seen in pictures).
 */
function bar(post: XPost, place: Place): string {
  const current = place === "page";
  const liked = post.liked ?? false;
  const reposted = post.reposted ?? false;
  const likes = post.counts?.like ?? (liked ? 13 : 12);
  const reposts = post.counts?.retweet ?? (reposted ? 4 : 3);
  const replies = post.counts?.reply ?? 2;
  const bookmarks = post.counts?.bookmark ?? 1;
  return `<div role="group" aria-label="${replies || 0} replies, ${reposts || 0} reposts, ${likes} likes, ${bookmarks} bookmarks, 99 views" class="css-175oi2r${current ? " stand-in-current" : ""} r-1kbdv8c r-18u37iz r-1wtj0ep">${[
    action({
      testid: "reply",
      label: `${replies || 0} Replies. Reply`,
      shape: "reply",
      count: replies,
    }),
    action({
      testid: reposted ? "unretweet" : "retweet",
      label: `${reposts || 0} reposts. ${reposted ? "Reposted" : "Repost"}`,
      shape: "retweet",
      count: reposts,
      colour: reposted ? "rgb(0, 186, 124)" : GREY,
      menu: true,
    }),
    action({
      testid: liked ? "unlike" : "like",
      label: `${likes} Likes. ${liked ? "Liked" : "Like"}`,
      shape: "like",
      count: likes,
      colour: liked ? "rgb(249, 24, 128)" : GREY,
    }),
    ...(current
      ? [
          action({
            testid: "bookmark",
            label: `${bookmarks} Bookmarks. Bookmark`,
            shape: "bookmark",
            count: bookmarks,
          }),
        ]
      : []),
    ...(place === "list"
      ? [
          post.withoutGrok ? "" : plain("grok", "Grok"),
          plain("bookmark", "Bookmark", { testid: "bookmark" }),
        ]
      : []),
  ].join(
    "",
  )}<div class="css-175oi2r" style="display: inline-grid;">${plain("share", "Share post", { last: true })}</div></div>`;
}

/** Who posted it: their name, their screen name, and where the post is in a list, its time. */
function userName(post: XPost, time: string | null): string {
  const user = escape(post.user);
  return `<div data-testid="User-Name" class="css-175oi2r r-1awozwy r-18u37iz"><a href="/${user}" role="link" class="css-175oi2r"><span class="css-1jxf684 r-b88u0q">${escape(post.name)}</span></a><a href="/${user}" role="link" tabindex="-1" class="css-175oi2r"><span class="css-1jxf684">@${user}</span></a>${time ?? ""}</div>`;
}

/** The link on a post's time, to the post. */
const timeLink = (post: XPost, when: string) =>
  `<a href="/${escape(post.user)}/status/${post.id}" aria-label="7:22 AM · Dec 22, 2026" role="link" class="css-146c3p1 r-1loqt21"><time datetime="2026-12-22T15:22:00.000Z">${when}</time></a>`;

/** A file of X's: a post's picture, or a poster's. */
const file = (kind: "media" | "profile_images", name: string) =>
  `https://pbs.twimg.com/${kind}/${escape(name)}?format=png&amp;name=small`;

/**
 * A post's picture, in a link to it, which names the picture, or in none.
 * The classic client as it has long been: no capture of it has a picture.
 */
function photo(post: XPost): string {
  if (!post.picture) return "";
  const picture = `<div aria-label="Image" data-testid="tweetPhoto" class="css-175oi2r"><img alt="Image" draggable="true" src="${file("media", post.id)}" class="css-9pa8cd"></div>`;
  return post.picture === "alone"
    ? picture
    : `<a href="/${escape(post.user)}/status/${post.id}/photo/1" role="link" class="css-175oi2r">${picture}</a>`;
}

/** A post's avatar in a list: an empty circle, or beside a picture a picture too, in a link to the poster. */
const avatar = (post: XPost) =>
  post.picture
    ? `<a href="/${escape(post.user)}" role="link" class="stand-in-avatar"><img alt="" src="${file("profile_images", post.user)}" class="css-9pa8cd"></a>`
    : '<div class="stand-in-avatar"></div>';

/** A post it quotes: a block of its own, which is a link but holds no link to the post. */
function quoted(post: XPost): string {
  return `<div class="css-175oi2r r-adacv"><span class="css-1jxf684 r-1loqt21">Quote</span><div role="link" tabindex="0" class="css-175oi2r r-1udh08x r-g6ijar">${userName(post, `<span class="css-1jxf684"> · </span><time datetime="2026-12-22T13:00:00.000Z">2h</time>`)}<div data-testid="tweetText" lang="en" dir="auto" class="css-146c3p1"><span class="css-1jxf684">${escape(post.text)}</span></div>${photo(post)}</div></div>`;
}

/**
 * A post as the classic client draws it: who posted it, its "More" button,
 * its text, a post it quotes, its time and its bar. On its own page
 * (`current`) its time comes after its text and what it quotes, with its
 * views; in a list it is in its head, beside who posted it.
 */
export function xArticle(
  post: XPost,
  { current = false, panel = false }: { current?: boolean; panel?: boolean } = {},
): string {
  const text = `<div data-testid="tweetText" lang="en" dir="auto" class="css-146c3p1"><span class="css-1jxf684">${escape(post.text)}</span></div>`;
  const quote = post.quotes ? quoted(post.quotes) : "";
  const more = `<div class="css-175oi2r r-18u37iz r-1h0z5md"><button aria-label="Grok actions" role="button" class="css-175oi2r r-1777fci" type="button"><div dir="ltr" class="css-146c3p1" style="color: ${GREY};"><div class="css-175oi2r r-xoduu5">${icon("caret")}</div></div></button><button data-testid="caret" aria-label="More" aria-haspopup="menu" aria-expanded="false" role="button" class="css-175oi2r r-1777fci" type="button"><div dir="ltr" class="css-146c3p1" style="color: ${GREY};"><div class="css-175oi2r r-xoduu5">${icon("caret")}</div></div></button></div>`;
  const head = `<div class="css-175oi2r r-18u37iz r-1wtj0ep stand-in-head">${userName(post, current ? null : `<span class="css-1jxf684"> · </span>${timeLink(post, "19h")}`)}${more}</div>`;
  const retweet = post.retweetedBy
    ? `<a href="/${escape(post.retweetedBy)}" role="link" class="css-175oi2r"><span data-testid="socialContext" class="css-1jxf684">${escape(post.retweetedBy)} reposted</span></a>`
    : "";
  const time = current
    ? `<div class="css-175oi2r r-18u37iz r-1q142lx">${timeLink(post, "7:22 AM · Dec 22, 2026")}<span class="css-1jxf684"> · </span><a href="/${escape(post.user)}/status/${post.id}/analytics" role="link" class="css-175oi2r"><span class="css-1jxf684">99 Views</span></a></div>`
    : "";
  return `<article role="article" tabindex="0" data-testid="tweet" class="css-175oi2r r-18u37iz r-1udh08x" data-stand-in-id="${post.id}" data-stand-in-user="${escape(post.user)}">${current ? "" : avatar(post)}<div class="css-175oi2r r-eqz5dr r-16y2uox r-1wbh5a2">${retweet}${head}${text}${photo(post)}${quote}${time}${bar(post, current ? "page" : panel ? "panel" : "list")}</div></article>`;
}

/**
 * A post of X's new client, which X serves signed out, as it was seen: its
 * head and its bar of `data-engagement-action`s, with none of the classic
 * client's testids.
 */
export function xSignedOutArticle(post: XPost): string {
  const button = (name: string, label: string) =>
    `<div class="min-w-0 flex-1" data-engagement-action="${name}"><button aria-label="${label}" aria-pressed="false" class="group x-engagement-button text-secondary" type="button"><span class="x-engagement-pill">${icon(name === "retweet" ? "retweet" : name)}</span></button></div>`;
  return `<article class="flex flex-col gap-1"><div class="flex items-start gap-2"><a class="x-link" href="/${escape(post.user)}">@${escape(post.user)}</a><button data-slot="xds-menu-trigger" aria-haspopup="menu" aria-expanded="false" aria-label="More" type="button" class="x-button">${icon("caret")}</button></div><div class="text-primary">${escape(post.text)}</div><a class="x-link" href="/${escape(post.user)}/status/${post.id}" aria-current="page">7:22 AM · Dec 22, 2026</a><div role="group" aria-label="3 reposts, 12 likes" class="flex items-center justify-between">${button("reply", "0 Replies. Reply")}${button("retweet", "3 reposts. Repost")}${button("like", "12 Likes. Like")}</div></article>`;
}

/**
 * X's look, as far as the stand-in draws it: its dark theme's few colours,
 * and what the classic client's classes on the bar and the head do, and its
 * menus.
 */
const STYLE = `<style>
  body { margin: 0; background: #000; color: #e7e9ea; font: 15px/20px -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  main { box-sizing: border-box; max-width: 600px; margin: 0 auto; border-inline: 1px solid #2f3336; }
  aside { position: absolute; top: 12px; left: calc(50% + 330px); width: 280px; } @media (max-width: 1240px) { aside { display: none; } }
  [role="tablist"] { display: flex; justify-content: space-around; border-bottom: 1px solid #2f3336; color: #71767b; }
  [role="tab"] { position: relative; padding: 16px; } [role="tab"][aria-selected="true"] { color: #e7e9ea; font-weight: 700; }
  .stand-in-line { position: absolute; inset: auto 16px 0; height: 4px; border-radius: 9999px; }
  .stand-in-avatar { flex: none; width: 40px; height: 40px; margin-right: 8px; border-radius: 50%; background: #2f3336; }
  article { display: block; padding: 12px 16px; border-bottom: 1px solid #2f3336; }
  a { color: inherit; text-decoration: none; }
  .css-175oi2r, .css-g5y9jx { display: flex; flex-direction: column; box-sizing: border-box; min-width: 0; }
  .r-18u37iz { flex-direction: row; } .r-1h0z5md { justify-content: flex-start; } .r-13awgt0 { flex: 1 1 0%; }
  .r-eqz5dr { flex-direction: column; } .r-16y2uox { flex-grow: 1; } .r-1wbh5a2 { flex-shrink: 1; }
  .r-1wtj0ep { justify-content: space-between; } .r-1awozwy { align-items: center; }
  /* The timeline's columns and its group at the right, as measured: 146px apart, and about 31px. */
  .r-1kbdv8c { margin-top: 12px; gap: 4px; } .stand-in-apart { margin-right: 8px; }
  /* A post's own page: its icons are larger, and its bar has 4px at each end, as measured. */
  .stand-in-current { padding-inline: 4px; } .stand-in-current .r-xoduu5 > svg { font-size: 18px; }
  /* The picture view: the picture, and the panel beside it, as wide as measured. */
  .stand-in-view { display: flex; height: 100vh; max-width: none; border: 0; }
  .stand-in-picture { flex: 1; display: flex; flex-direction: column; min-width: 0; } .stand-in-picture > div:first-child { flex: 1; background: linear-gradient(#2f4858, #86bbd8); }
  .stand-in-picture > [role="group"] { align-self: center; width: 600px; margin: 12px; }
  .stand-in-panel { flex: none; box-sizing: border-box; width: 349px; border-left: 1px solid #2f3336; overflow-y: auto; scrollbar-width: none; }
  .stand-in-avatar { overflow: hidden; } img.css-9pa8cd { display: block; width: 100%; height: 100%; object-fit: cover; }
  [data-testid="tweetPhoto"] { height: 120px; margin-top: 8px; } .stand-in-picture > div:first-child { min-height: 0; }
  .r-b88u0q { font-weight: 700; } .r-1jxf684, .css-1jxf684 { color: inherit; }
  [data-testid="User-Name"] { gap: 4px; color: #71767b; } [data-testid="User-Name"] a:first-child { color: #e7e9ea; }
  [data-testid="tweetText"] { display: block; margin: 4px 0; }
  .r-adacv { margin-top: 12px; color: #71767b; }
  .r-g6ijar { margin-top: 4px; padding: 12px; border: 1px solid #2f3336; border-radius: 16px; color: #e7e9ea; }
  .r-1q142lx { margin-top: 12px; gap: 4px; color: #71767b; }
  button.r-1777fci { all: unset; cursor: pointer; display: inline-flex; flex-shrink: 0; min-width: 0; align-items: center; }
  .css-146c3p1 { display: flex; flex-direction: row; align-items: center; font-size: 13px; }
  .r-xoduu5 { display: inline-flex; position: relative; }
  .r-xoduu5 > svg { width: 1.25em; height: 1.25em; font-size: 15px; fill: currentColor; padding: 8px; margin: -8px; border-radius: 9999px; }
  [data-testid="reply"]:hover .css-146c3p1, [data-testid="bookmark"]:hover .css-146c3p1, [aria-label="Share post"]:hover .css-146c3p1 { color: rgb(29, 155, 240) !important; }
  [data-testid="retweet"]:hover .css-146c3p1 { color: rgb(0, 186, 124) !important; }
  [data-testid="like"]:hover .css-146c3p1 { color: rgb(249, 24, 128) !important; }
  [data-testid="reply"]:hover svg, [data-testid="bookmark"]:hover svg { background: rgb(29 155 240 / 0.1); }
  .r-xoduu5.r-1udh08x { overflow: hidden; } .r-xoduu5.r-1udh08x > span { padding-left: 4px; }
  #layers [role="menu"] { position: absolute; z-index: 10; min-width: 220px; padding: 4px 0; background: #000; border-radius: 12px; box-shadow: rgb(255 255 255 / 0.2) 0 0 15px, rgb(255 255 255 / 0.15) 0 0 3px 1px; }
  #layers [role="menuitem"] { display: flex; padding: 12px 16px; font-weight: 700; cursor: pointer; }
  #layers [role="menuitem"]:hover { background: rgb(22 24 28); }
  [role="dialog"] { position: fixed; inset: 30% auto auto 50%; transform: translateX(-50%); padding: 32px; background: #000; border: 1px solid #2f3336; border-radius: 16px; }
</style>`;

/** The tabs over a timeline: the one shown has a line under it in the accent (seen in a picture). */
const tabs = (accent: string) =>
  `<div role="tablist"><div role="tab" aria-selected="true">For you<div class="stand-in-line" style="background-color: ${accent};"></div></div><div role="tab" aria-selected="false">Following</div></div>`;

/** The column beside the posts, whose "Show more" is in the accent (seen in a picture). */
const sidebar = (accent: string) =>
  `<aside data-testid="sidebarColumn"><h2 style="color: rgb(231, 233, 234);">What’s happening</h2><a href="/explore/tabs/for-you" role="link" class="css-175oi2r"><div dir="ltr" class="css-146c3p1" style="color: ${accent};"><span class="css-1jxf684">Show more</span></div></a></aside>`;

/** A page of X's, as its server sends it, with the stand-in's script where the browser runs it. */
export function xPage({
  title,
  articles,
  signedOut = false,
  list = false,
  accent = BLUE,
  script = "",
  undrawn = false,
}: {
  title: string;
  articles: string[];
  signedOut?: boolean;
  /** Whether the page comes without its posts, which its script then draws (`xScript`). */
  undrawn?: boolean;
  /** A timeline, with its tabs over it. */
  list?: boolean;
  /** The colour the account chose for its X. */
  accent?: string;
  /** The stand-in's script, for a browser: none in a unit test, which runs `xScript` itself. */
  script?: string;
}): string {
  // Signed out, X's new client has its "Log in" and "Sign up" at the top (seen).
  const top = signedOut
    ? `<div class="flex items-center gap-2"><a data-interaction="mobile-top-bar-log-in" href="/i/jf/onboarding/web?mode=login">Log in</a><a href="/i/jf/onboarding/web?mode=signup">Sign up</a></div>`
    : "";
  const posts = undrawn
    ? `<template class="stand-in-undrawn">${articles.join("")}</template>`
    : articles.join("");
  return `<!DOCTYPE html>
<html lang="en" dir="ltr"><head>
<meta charset="utf-8">
<title>${escape(title)}</title>
${STYLE}
</head>
<body>
${top}
<main>${list ? tabs(accent) : ""}${posts}</main>
${signedOut ? "" : sidebar(accent)}
<div id="layers"></div>
${script}
</body></html>`;
}

/** A post's own page, `/<user>/status/<id>`: the classic client's, or signed out the new client's. */
export function xPostPage(
  post: XPost,
  {
    signedOut = false,
    accent,
    script = "",
    undrawn = false,
  }: {
    signedOut?: boolean;
    accent?: string;
    script?: string;
    undrawn?: boolean;
  } = {},
): string {
  return xPage({
    title: `${post.name} on X: "${post.text}"`,
    articles: [signedOut ? xSignedOutArticle(post) : xArticle(post, { current: true })],
    signedOut,
    accent,
    script,
    undrawn,
  });
}

/**
 * The picture view, `/<user>/status/<id>/photo/1`, as a click on a picture
 * opens it: the picture with a bar of its own under it, and at the right a
 * panel with the post and its replies (seen in a picture). That the bar under
 * the picture is in no `article` is inferred.
 */
export function xPicturePage(
  post: XPost,
  replies: readonly XPost[],
  { accent, script = "" }: { accent?: string; script?: string } = {},
): string {
  const view = `<div class="stand-in-picture"><div><img alt="Image" draggable="true" src="${file("media", post.id)}" class="css-9pa8cd"></div>${bar(post, "panel")}</div><div class="stand-in-panel">${[
    xArticle(post, { current: true }),
    ...replies.map((reply) => xArticle(reply, { panel: true })),
  ].join("")}</div>`;
  return xPage({
    title: `${post.name} on X: "${post.text}"`,
    articles: [view],
    accent,
    script,
  })
    .replace("<main>", '<main class="stand-in-view">')
    .replace(/<aside.*<\/aside>/, "");
}

/** A list of posts, as the owner's timeline shows them. */
export function xListPage(
  posts: readonly XPost[],
  { accent, script = "" }: { accent?: string; script?: string } = {},
): string {
  return xPage({
    title: "Home / X",
    articles: posts.map((post) => xArticle(post)),
    list: true,
    accent,
    script,
  });
}

/**
 * What X's page does on a click, in the document: Like turns its button
 * into `unlike` and back, the repost button opens its menu, whose item
 * reposts or takes the repost back, and the "More" button opens its menu,
 * whose item follows the poster or no longer; a menu closes on Escape, on a
 * click beside it and on its trigger. Signed out (the new client), Like and
 * Repost open X's dialog instead. What was done is told to `report`. Gives
 * back what stops it.
 *
 * Where `waits` names something, a post is drawn and a menu opens and closes
 * only once the page has waited for it, as a page does that measures what it
 * draws (React Native Web measures by a timer of no time, and hears of a
 * layout by a `ResizeObserver`). Where it `goes`, a `popstate` has it `read`
 * the post of the address, and draw it in place of the one it shows.
 *
 * It is put into a browser's page as its own source: it reaches nothing
 * outside itself.
 */
export function xScript(
  document: Document,
  report: (done: XDone) => void,
  behaviour: XBehaviour = {},
  read: (path: string) => Promise<string | null> = () => Promise.resolve(null),
): () => void {
  const after = behaviour.after ?? 0;
  const waits = behaviour.waits ?? [];
  const never = new Set<string>(behaviour.never ?? []);
  const following = new Set<string>(behaviour.following ?? []);
  const picks = new WeakMap<Element, () => void>();
  let open: { trigger: Element; menu: HTMLElement } | null = null;
  let dialog: HTMLElement | null = null;

  /** Show something once the page has waited for what it waits for, at once where that is nothing. */
  const later = (show: () => void, at = 0): void => {
    const then = () => later(show, at + 1);
    const wait = waits[at];
    if (!wait) show();
    else if (wait === "timer") setTimeout(then, 0);
    else if (wait === "frame") requestAnimationFrame(then);
    else {
      const box = document.createElement("div");
      box.style.cssText = "position: absolute; width: 1px; height: 1px; opacity: 0;";
      document.body.append(box);
      const end = () => {
        box.remove();
        then();
      };
      if (wait === "resize") {
        const observer = new ResizeObserver(() => {
          observer.disconnect();
          end();
        });
        observer.observe(box);
      } else {
        box.style.transition = "opacity 150ms";
        box.addEventListener("transitionend", end, { once: true });
        // The transition begins from what the box is drawn with now.
        box.getBoundingClientRect();
        box.style.opacity = "1";
      }
    }
  };
  /** Do what X does once its request is answered, unless it never is. */
  const answer = (action: string, done: () => void) => {
    if (never.has(action)) return;
    if (after) setTimeout(done, after);
    else done();
  };
  const closeMenu = () => {
    const was = open;
    if (!was) return;
    open = null;
    later(() => {
      was.menu.remove();
      was.trigger.setAttribute("aria-expanded", "false");
    });
  };
  const openMenu = (
    trigger: Element,
    items: { words: string; testid?: string; link?: string; pick: () => void }[],
  ) => {
    closeMenu();
    const layers = document.getElementById("layers") ?? document.body;
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    for (const { words, testid, link, pick } of items) {
      const item = document.createElement(link ? "a" : "div");
      item.setAttribute("role", "menuitem");
      if (testid) item.setAttribute("data-testid", testid);
      if (link) item.setAttribute("href", link);
      item.tabIndex = 0;
      const text = document.createElement("span");
      text.textContent = words;
      item.append(text);
      picks.set(item, pick);
      menu.append(item);
    }
    const box = trigger.getBoundingClientRect();
    menu.style.top = `${box.bottom + (document.defaultView?.scrollY ?? 0)}px`;
    menu.style.left = `${Math.max(8, box.right - 220)}px`;
    later(() => {
      layers.append(menu);
      trigger.setAttribute("aria-expanded", "true");
      open = { trigger, menu };
    });
  };
  /** Turn a button of the bar, as X does: its testid, its words, its count and its colour. */
  const turn = (
    button: Element,
    testid: string,
    [noun, verb]: [string, string],
    colour: string,
    step: number,
  ) => {
    button.setAttribute("data-testid", testid);
    const shown = button.querySelector(
      '[data-testid="app-text-transition-container"] span',
    );
    // "1.3K" stays "1.3K", as one more does not show in it.
    const was = shown?.textContent ?? "";
    const n = Number.isNaN(Number(was)) ? was : String(Number(was) + step);
    if (shown) shown.textContent = n;
    button.setAttribute("aria-label", `${n} ${noun}. ${verb}`);
    const face = button.querySelector<HTMLElement>('div[dir="ltr"]');
    if (face) face.style.color = colour;
  };
  const signIn = (heading: string) => {
    dialog?.remove();
    dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("data-slot", "xds-modal-surface");
    const h2 = document.createElement("h2");
    h2.textContent = heading;
    dialog.append(h2);
    document.body.append(dialog);
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    closeMenu();
    dialog?.remove();
    dialog = null;
  };
  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const picked = target.closest('[role="menuitem"]');
    if (picked && open?.menu.contains(picked)) {
      event.preventDefault();
      const pick = picks.get(picked);
      closeMenu();
      pick?.();
      return;
    }
    const button = target.closest("button");
    if (open) {
      const was = open.trigger;
      closeMenu();
      if (button === was) return;
    }
    const article = button?.closest("article");
    if (!button || !article) return;
    const id = article.getAttribute("data-stand-in-id") ?? "";
    const user = article.getAttribute("data-stand-in-user") ?? "";

    // Signed out, the new client: its dialog, and nothing done.
    const engagement = button
      .closest("[data-engagement-action]")
      ?.getAttribute("data-engagement-action");
    if (engagement === "like") return signIn("Like a post to share the love.");
    if (engagement === "retweet") return signIn("Repost to spread the word.");

    const testid = button.getAttribute("data-testid");
    if (testid === "like" || testid === "unlike") {
      const liked = testid === "unlike";
      answer(liked ? "unlike" : "like", () => {
        turn(
          button,
          liked ? "like" : "unlike",
          ["Likes", liked ? "Like" : "Liked"],
          liked ? "rgb(113, 118, 123)" : "rgb(249, 24, 128)",
          liked ? -1 : 1,
        );
        report({ action: liked ? "unlike" : "like", id });
      });
    } else if (testid === "retweet" || testid === "unretweet") {
      const reposted = testid === "unretweet";
      openMenu(button, [
        {
          words: reposted ? "Undo repost" : "Repost",
          testid: reposted ? "unretweetConfirm" : "retweetConfirm",
          pick: () =>
            answer(reposted ? "unrepost" : "repost", () => {
              turn(
                button,
                reposted ? "retweet" : "unretweet",
                ["reposts", reposted ? "Repost" : "Reposted"],
                reposted ? "rgb(113, 118, 123)" : "rgb(0, 186, 124)",
                reposted ? -1 : 1,
              );
              report({ action: reposted ? "unrepost" : "repost", id });
            }),
        },
        {
          words: "Quote",
          link: "/compose/post",
          pick: () => report({ action: "quote", id }),
        },
      ]);
    } else if (testid === "caret") {
      const follows = following.has(user);
      openMenu(button, [
        { words: "Not interested in this post", pick: () => undefined },
        {
          words: `${follows ? "Unfollow" : "Follow"} @${user}`,
          pick: () =>
            answer(follows ? "unfollow" : "follow", () => {
              if (follows) following.delete(user);
              else following.add(user);
              report({ action: follows ? "unfollow" : "follow", user });
            }),
        },
        { words: "Embed post", pick: () => undefined },
      ]);
    }
  };
  /** Draw posts in place of what the page shows. */
  const draw = (html: string) =>
    later(() =>
      document
        .querySelector("main")
        ?.replaceChildren(document.createRange().createContextualFragment(html)),
    );
  // X's client follows the browser's Back: it reads the post of the new address, and draws it.
  const onPop = () => {
    void read(document.location.pathname).then((html) => {
      if (html !== null) draw(html);
    });
  };
  // A page whose posts its script draws, as X's does.
  const undrawn = document.querySelector<HTMLTemplateElement>(
    "template.stand-in-undrawn",
  );
  if (undrawn) draw(undrawn.innerHTML);
  const view = document.defaultView;
  if (behaviour.goes) view?.addEventListener("popstate", onPop);
  document.addEventListener("click", onClick);
  document.addEventListener("keydown", onKey);
  return () => {
    view?.removeEventListener("popstate", onPop);
    document.removeEventListener("click", onClick);
    document.removeEventListener("keydown", onKey);
    closeMenu();
  };
}
