// Danbooru's pages as the tool reads them, built after the real markup
// (danbooru.donmai.us, seen on 2026-12-20) with what the tool does not read
// left out and made-up tags. The unit tests put them into happy-dom
// (`showDanbooru`), and the browser tests' stand-in serves them at
// `https://danbooru.donmai.us/` (`tests/e2e/danbooru.ts`), so that both see
// the same page. Its posts are `POSTS`, which `danbooru-api.ts` answers the
// site's API with.
import { showPage } from "./show-page.ts";

/** Who the page says is signed in; null for nobody. */
export type DanbooruUser = { id: number; name: string } | null;

/** The made-up account the pages are signed in as, unless a test says otherwise. */
export const DANBOORU_USER: DanbooruUser = { id: 424242, name: "stand_in_owner" };

/** The sidebar's tags of the posts page: made up, one with parentheses in its name. */
export const SIDEBAR_TAGS = ["red_scarf", "two_cats", "lighthouse", "harbor_(place)"];

/** The tags of the post page's list, by category. */
export const POST_TAGS = {
  artist: ["made_up_artist"],
  copyright: ["stand_in_(series)"],
  general: ["red_scarf", "lighthouse"],
};

/** Where Danbooru keeps its pictures and videos. */
export const CDN = "https://cdn.donmai.us";

/**
 * A post as `/posts.json` answers it, with the fields the real answer has
 * that the tool reads (`danbooru-real/api.json` of #46), and no others.
 */
export type StandInPost = {
  id: number;
  score: number;
  up_score: number;
  down_score: number;
  fav_count: number;
  rating: "g" | "s" | "q" | "e";
  file_ext: string;
  image_width: number;
  image_height: number;
  source: string;
  pixiv_id: number | null;
  /** The sample, 850 wide, or the file itself where it is no picture. */
  large_file_url: string;
  /** The original file. */
  file_url: string;
  tag_string_artist: string;
  tag_string_copyright: string;
  tag_string_character: string;
  tag_string_general: string;
  tag_string_meta: string;
  /** Its notes and its artist's words: a post without them lacks the fields. */
  notes?: StandInNote[];
  artist_commentary?: StandInCommentary;
};

/** A note as a post's answer has it: where it is on the original, and its words, HTML. */
export type StandInNote = {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  is_active: boolean;
  body: string;
};

/** An artist's words to a post, in DText, each empty where there are none. */
export type StandInCommentary = {
  original_title: string;
  original_description: string;
  translated_title: string;
  translated_description: string;
};

/** What the notes of `notesOn` say, in turn: made up, and written as Danbooru's users write them. */
const NOTE_BODIES = [
  "The boat leaves at six. We still have time.",
  '<div style="color:black; font-family: comic; font-size: 15px;">You said that yesterday too.</div>',
  "<b>Whoa...</b>",
  "Did somebody feed the cats?<br>Both of them look at me.",
  '<div style="font-size:300%; font-weight: bold; font-family:slab sans">SPLASH</div>',
  "<i>Harbour master</i>",
  "No, that is the lighthouse. The harbour is on the other side of the hill, and it is much further than it looks.",
  "Right.",
];

/** `count` made-up notes, spread over a picture of `width` by `height` in rows, as on a page of a manga. */
export function notesOn(count: number, width: number, height: number): StandInNote[] {
  const columns = Math.max(1, Math.round(Math.sqrt((count * width) / height)));
  const rows = Math.ceil(count / columns);
  return Array.from({ length: count }, (_, at) => {
    const column = at % columns;
    const row = Math.floor(at / columns);
    const wide = Math.round(Math.min(width * 0.2, (width / columns) * 0.5));
    const high = Math.round(Math.min(height * 0.12, (height / rows) * 0.5));
    return {
      id: 7000 + at,
      // No row stands exactly under the one before.
      x: Math.round(((column + 0.12 + 0.22 * (row % 2)) * width) / columns),
      y: Math.round(((row + 0.15 + 0.12 * (column % 2)) * height) / rows),
      width: wide,
      height: high,
      is_active: true,
      body: NOTE_BODIES[at % NOTE_BODIES.length] as string,
    };
  });
}

/** An artist's words, translated, with a few of DText's marks. */
export const COMMENTARY: StandInCommentary = {
  original_title: "Im Hafen",
  original_description: "Eine kurze Seite zwischen zwei größeren.",
  translated_title: "At the harbour",
  translated_description:
    'A short page I drew between two [b]bigger[/b] ones.\r\nThe boat comes back next week: "see here":[https://painter.example/harbour].',
};

/** The posts of a search, page by page: three a page, and two pages. */
export const PAGES = [
  [1001, 1002, 1003],
  [2001, 2002, 2003],
] as const;

/** The posts of the first page, which every page that lists posts shows unless told. */
export const POST_IDS: readonly number[] = PAGES[0];

/** How many posts a page lists, as the page says of the account. */
export const PER_PAGE = 3;

/** The width of a sample, as Danbooru makes them. */
const SAMPLE_WIDTH = 850;

/** A picture's two files on the CDN, as Danbooru names them, made up. */
function pictureFiles(id: number, ext: string, width: number) {
  const name = `post${id}`;
  const folder = `${String(id).slice(0, 2)}/${String(id).slice(2)}`;
  const original = `${CDN}/original/${folder}/${name}.${ext}`;
  return {
    file_url: original,
    large_file_url:
      width > SAMPLE_WIDTH ? `${CDN}/sample/${folder}/sample-${name}.${ext}` : original,
  };
}

function picture(
  id: number,
  [image_width, image_height]: [number, number],
  more: Partial<StandInPost> = {},
): StandInPost {
  return {
    id,
    score: 3,
    up_score: 3,
    down_score: 0,
    fav_count: 2,
    rating: "g",
    file_ext: "png",
    image_width,
    image_height,
    source: "",
    pixiv_id: null,
    ...pictureFiles(id, "png", image_width),
    tag_string_artist: "made_up_artist",
    tag_string_copyright: "stand_in_(series)",
    tag_string_character: "",
    tag_string_general: SIDEBAR_TAGS.join(" "),
    tag_string_meta: "highres",
    ...more,
  };
}

/**
 * Every post of the stand-in, by id: pictures of a few sizes, one whose
 * source is pixiv's picture (which the preview links as the artwork's page),
 * and one video, whose file the browser tests' stand-in serves as a second
 * of sound, which a `<video>` plays as it plays a video.
 */
export const POSTS: ReadonlyMap<number, StandInPost> = new Map(
  [
    picture(1001, [1200, 1600], {
      source: "https://i.pximg.net/img-original/img/2024/01/01/00/00/00/9001_p0.png",
      pixiv_id: 9001,
      tag_string_character: "made_up_girl",
    }),
    picture(1002, [1600, 1200], {
      score: 7,
      up_score: 8,
      down_score: -1,
      // The stand-in X's post of `X_POSTS.fresh` (`x.ts`), which a share likes.
      source: "https://x.com/made_up_artist/status/1870000000000000001",
    }),
    {
      ...picture(1003, [640, 360], { file_ext: "mp4", tag_string_meta: "video sound" }),
      file_url: `${CDN}/original/10/03/post1003.mp4`,
      large_file_url: `${CDN}/original/10/03/post1003.mp4`,
    },
    picture(2001, [900, 1200], { rating: "s" }),
    picture(2002, [1000, 1000]),
    picture(2003, [700, 900]),
  ].map((post) => [post.id, post]),
);

/** An artist as `/artists.json` answers them, with the fields the tool asks for. */
export type StandInArtist = {
  id: number;
  name: string;
  other_names: string[];
  is_deleted: boolean;
  is_banned: boolean;
  tag: { post_count: number };
  urls: { url: string; is_active: boolean }[];
};

/**
 * The artists Danbooru has an entry of: the one of every post, with their
 * accounts as Danbooru keeps them, several times and some of them closed, and
 * a second one. `made_up_guest` is a tag without an entry.
 */
export const ARTISTS: ReadonlyMap<string, StandInArtist> = new Map(
  [
    {
      id: 501,
      name: "made_up_artist",
      other_names: ["Made_Up_Artist", "Painter_Made-up", "mua_art"],
      is_deleted: false,
      is_banned: false,
      tag: { post_count: 1445 },
      urls: [
        { url: "https://painter.example/gallery", is_active: true },
        { url: "https://old-pictures.example/mua", is_active: false },
        { url: "https://www.pixiv.net/stacc/mua-art", is_active: true },
        { url: "https://www.pixiv.net/users/9100", is_active: true },
        { url: "https://www.pixiv.net/fanbox/creator/9100", is_active: true },
        { url: "https://mua-art.fanbox.cc", is_active: true },
        { url: "https://x.com/i/user/9200", is_active: true },
        { url: "https://x.com/made_up_artist", is_active: true },
        { url: "https://twitter.com/mua_old", is_active: false },
      ],
    },
    {
      id: 502,
      name: "made_up_painter",
      other_names: [],
      is_deleted: false,
      is_banned: false,
      tag: { post_count: 24 },
      urls: [{ url: "https://x.com/made_up_painter", is_active: true }],
    },
  ].map((artist) => [artist.name, artist]),
);

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** `<body>` with what the page says of the account, as Danbooru writes it. */
function body(
  user: DanbooruUser,
  page: "index" | "show",
  theme: DanbooruTheme,
): string {
  const attributes: Record<string, string> = {
    lang: "en",
    class: `c-posts a-${page} flex flex-col`,
    "data-controller": "posts",
    "data-action": page,
    "data-layout": "sidebar",
    "data-current-user-id": user ? String(user.id) : "null",
    "data-current-user-name": user ? user.name : "Anonymous",
    "data-current-user-theme": theme,
    "data-current-user-per-page": String(PER_PAGE),
    "data-current-user-is-anonymous": user ? "false" : "true",
  };
  const written = Object.entries(attributes)
    .map(([name, value]) => `${name}="${escape(value)}"`)
    .join(" ");
  return `<body ${written}>`;
}

/** The sidebar's search, as Danbooru writes it, with what was searched in it. */
function searchBox(tags: string): string {
  return `<section id="search-box">
  <h2>Search</h2>
  <form id="search-box-form" class="flex" action="/posts" accept-charset="UTF-8" method="get">
    <input type="text" name="tags" id="tags" value="${escape(tags)}" class="flex-auto ui-autocomplete-input" data-shortcut="q" data-autocomplete="tag-query" autocapitalize="none" autocomplete="off" title="Shortcut is q">
    <input type="hidden" name="z" id="z" value="5">
    <button id="search-box-submit" type="submit">Search</button>
  </form>
</section>`;
}

/**
 * What the sidebar has for a signed-in account: the mode of a click on a
 * thumbnail, and the field of the tag script. An anonymous visit was all
 * that was seen of the real site, which has neither, so they are written as
 * the user script reads them: `#mode-box select[name="mode"]` and
 * `#tag-script-field`.
 */
const MODE_BOX = `<section id="mode-box">
  <h2>Mode</h2>
  <form action="/">
    <select name="mode">
      <option value="view">View</option>
      <option value="edit">Edit</option>
      <option value="tag-script">Tag script</option>
      <option value="add-fav">Favorite</option>
      <option value="remove-fav">Unfavorite</option>
    </select>
  </form>
  <input id="tag-script-field" placeholder="Enter tag script">
</section>`;

/** A tag of the posts page's sidebar: its wiki link right in the item. */
function sidebarTag(tag: string): string {
  return `<li class="tag-type-0" data-tag-name="${escape(tag)}" data-is-deprecated="false">
    <a class="wiki-link" href="/wiki_pages/${encodeURIComponent(tag)}?z=2">?</a>
    <a class="search-tag" href="/posts?tags=${encodeURIComponent(tag)}&amp;z=2">${escape(tag.replaceAll("_", " "))}</a>
    <span class="post-count" title="1234">1.2k</span>
  </li>`;
}

/** A tag of a post page's list: its wiki link in a span of its own. */
function listedTag(tag: string, type: number): string {
  return `<li class="flex tag-type-${type}" data-tag-name="${escape(tag)}" data-is-deprecated="false">
  <span class="mr-2"><a class="wiki-link" href="/wiki_pages/${encodeURIComponent(tag)}?z=1">?</a></span>
  <span><a class="search-tag" href="/posts?tags=${encodeURIComponent(tag)}&amp;z=1">${escape(tag.replaceAll("_", " "))}</a>&nbsp;<span class="post-count" title="12">12</span></span>
</li>`;
}

/** The thumbnail's size: the post's, within 180 by 180. */
function thumbnailSize(post: StandInPost | undefined): [number, number] {
  const [width, height] = post ? [post.image_width, post.image_height] : [150, 180];
  const scale = Math.min(1, 180 / width, 180 / height);
  return [Math.round(width * scale), Math.round(height * scale)];
}

/** A post of the list, as Danbooru writes one, with a blank picture. */
function postPreview(id: number, tags: string): string {
  const post = POSTS.get(id);
  const [width, height] = thumbnailSize(post);
  const picture = `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#2b2d42"/></svg>`,
  )}`;
  return `<article id="post_${id}" class="post-preview post-preview-fit-compact post-preview-180" data-id="${id}" data-tags="${escape(SIDEBAR_TAGS.join(" "))}" data-rating="${post?.rating ?? "g"}" data-flags="" data-score="${post?.score ?? 0}">
  <div class="post-preview-container">
    <a class="post-preview-link" draggable="false" href="/posts/${id}?q=${encodeURIComponent(tags)}">
      <picture><img src="${picture}" width="${width}" height="${height}" class="post-preview-image" alt="post #${id}" draggable="false"></picture>
    </a>
  </div>
</article>`;
}

/**
 * The paginator under the posts, as Danbooru writes it: a link to the
 * previous page and to the next, or a `span` where there is none.
 */
function paginator(tags: string, at: number, pages: number): string {
  const href = (page: number) =>
    `/posts?page=${page}&amp;tags=${encodeURIComponent(tags)}`;
  const prev =
    at > 1
      ? `<a class="paginator-prev" rel="prev" data-shortcut="a left" href="${href(at - 1)}">&lt;</a>`
      : `<span class="paginator-prev" rel="prev">&lt;</span>`;
  const next =
    at < pages
      ? `<a class="paginator-next" rel="next" data-shortcut="d right" href="${href(at + 1)}">&gt;</a>`
      : `<span class="paginator-next" rel="next">&gt;</span>`;
  const numbers = Array.from({ length: pages }, (_, i) => i + 1)
    .map((page) =>
      page === at
        ? `<span class="paginator-current font-bold">${page}</span>`
        : `<a class="paginator-page desktop-only" href="${href(page)}">${page}</a>`,
    )
    .join("\n");
  return `<div class="paginator numbered-paginator mt-8 mb-4 space-x-2 flex justify-center items-center">
  ${prev}
  ${numbers}
  ${next}
</div>`;
}

/** Danbooru's theme, which an account chooses. */
export type DanbooruTheme = "light" | "dark";

/**
 * The colours of Danbooru's light theme, measured in pictures of the real
 * site, but for an error's ground and edge, which were not seen.
 */
const LIGHT = `
    --body-background-color: #fff; --text-color: #000; --muted-text-color: #9192a7;
    --link-color: #0075f8; --form-input-border-color: #d1d1da; --form-input-background: #fff;
    --default-border-color: #d1d1da; --subnav-menu-background-color: #f4f6ff;
    --button-primary-background-color: #0075f8; --button-text-color: #fff;
    --notice-info-background: #fdf6e6; --notice-info-border-color: #f7e7c3;
    --notice-error-background: #ffe5e5; --notice-error-border-color: #ffb3b3;`;

/**
 * The few colours and buttons of Danbooru's theme that the tool's own
 * styles take, so that what is drawn in the stand-in can be looked at.
 */
const styleOf = (theme: DanbooruTheme) => `<style>
  :root {
    --body-background-color: #222330; --text-color: #e8e8ec; --muted-text-color: #9192a7;
    --link-color: #009be6; --form-input-border-color: #777892; --form-input-background: #2c2d3f;
    --default-border-color: #3a3b4f; --subnav-menu-background-color: #2c2d3f;
    --button-primary-background-color: #009be6; --button-text-color: #fff;
    --success-color: #35c64a; --error-color: #ff5a5b;
    --notice-info-background: #2c2d3f; --notice-info-border-color: #3a3b4f;
    --notice-error-background: #4a2020; --notice-error-border-color: #c00004;
    --chip-yellow-background-color: #4a3f10; --chip-yellow-border-color: #ead084;
    --chip-red-border-color: #ff5a5b;
    --post-upvote-color: #35c64a; --post-downvote-color: #ff5a5b;${theme === "light" ? LIGHT : ""}
  }
  body { margin: 0; background: var(--body-background-color); color: var(--text-color); font: 14px sans-serif; }
  a { color: var(--link-color); }
  #page { margin: 1rem 2rem; }
  .sidebar-container { display: flex; gap: 0.75rem; }
  #sidebar { width: 15rem; }
  .posts-container { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .post-preview { width: 180px; height: 180px; display: flex; align-items: center; justify-content: center; }
  .button-primary { background: var(--button-primary-background-color); color: #fff; border: 0; border-radius: 4px; padding: 0.25rem 0.75rem; }
  .button-outline-primary { background: none; color: var(--link-color); border: 1px solid var(--link-color); border-radius: 4px; padding: 0.25rem 0.75rem; }
</style>`;

/** The token the pages carry where a test names none. */
export const PAGE_TOKEN = "the csrf token of the test";

function page(
  title: string,
  user: DanbooruUser,
  kind: "index" | "show",
  main: string,
  csrfToken: string,
  theme: DanbooruTheme,
) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escape(title)} | Danbooru</title>
  <meta name="csrf-param" content="authenticity_token">
  <meta name="csrf-token" content="${escape(csrfToken)}">
  ${styleOf(theme)}
</head>
${body(user, kind, theme)}
<header id="top"><nav id="nav"><a href="/posts">Posts</a></nav></header>
<div id="page" class="relative flex-1 mx-8 mt-4 sm:mx-2 sm:mt-2">
${main}
</div>
</body>
</html>`;
}

/**
 * The posts page: the list of a search, `/` and `/posts?tags=…`, at `page`
 * (from 1) of `PAGES`, after the posts `added` to it, which came since. A
 * signed-in account has the mode box in its sidebar. Where `hidden` posts of
 * the page are kept from the account, they are not in it, and it says so.
 * `csrfToken` is the session's token, which the page's meta carries.
 */
export function postsPage({
  tags = "",
  user = DANBOORU_USER,
  page: at = 1,
  added = [],
  hidden = 0,
  csrfToken = PAGE_TOKEN,
  theme = "dark",
}: {
  tags?: string;
  user?: DanbooruUser;
  page?: number;
  added?: readonly number[];
  hidden?: number;
  csrfToken?: string;
  theme?: DanbooruTheme;
} = {}): string {
  const ids = [...added, ...(PAGES[at - 1] ?? [])];
  return page(
    tags || "Posts",
    user,
    "index",
    `<div id="c-posts"><div id="a-index">
  <div class="sidebar-container flex sm:flex-col gap-3">
    <aside id="sidebar" class="flex-0 break-words sm:order-2">
      ${searchBox(tags)}
      ${user ? MODE_BOX : ""}
      <section id="tag-box">
        <h2>Tags</h2>
        <ul class="tag-list search-tag-list">
          ${SIDEBAR_TAGS.map(sidebarTag).join("\n")}
        </ul>
      </section>
    </aside>
    <section id="content" class="flex-1 sm:order-1">
      <div id="posts">
        <div class="post-gallery post-gallery-grid post-gallery-180">
          <div class="posts-container gap-2">
            ${ids.map((id) => postPreview(id, tags)).join("\n")}
          </div>
          ${hidden ? `<div class="fineprint hidden-posts-notice">${hidden} post(s) on this page require a <a href="/upgrade">Gold account</a> to view.</div>` : ""}
        </div>
        ${paginator(tags, at, PAGES.length)}
      </div>
    </section>
  </div>
</div></div>`,
    csrfToken,
    theme,
  );
}

/** A post's page, `/posts/<id>`: the search, and the post's tags by category. */
export function postPage({
  id = POST_IDS[0] ?? 1,
  tags = "",
  user = DANBOORU_USER,
  csrfToken = PAGE_TOKEN,
  theme = "dark",
}: {
  id?: number;
  tags?: string;
  user?: DanbooruUser;
  csrfToken?: string;
  theme?: DanbooruTheme;
} = {}): string {
  const types = { artist: 1, copyright: 3, general: 0 } as const;
  const lists = Object.entries(POST_TAGS)
    .map(
      ([category, names]) => `<h3 class="${category}-tag-list">${category}</h3>
    <ul class="${category}-tag-list">
      ${names.map((name) => listedTag(name, types[category as keyof typeof types])).join("\n")}
    </ul>`,
    )
    .join("\n");
  return page(
    `Post #${id}`,
    user,
    "show",
    `<div id="c-posts"><div id="a-show">
  <div class="sidebar-container flex sm:flex-col gap-3">
    <aside id="sidebar" class="flex-0 break-words sm:order-2">
      ${searchBox(tags)}
      <section id="tag-list">
        <div class="tag-list categorized-tag-list">
          ${lists}
        </div>
      </section>
    </aside>
    <section id="content" class="flex-1 sm:order-1">
      <section id="post-info"><h2>Post #${id}</h2></section>
    </section>
  </div>
</div></div>`,
    csrfToken,
    theme,
  );
}

/**
 * Put a page of `postsPage` or `postPage` into the document of a unit test,
 * in place of what it held (`showPage`).
 */
export function showDanbooru(html: string): void {
  showPage(html);
}
