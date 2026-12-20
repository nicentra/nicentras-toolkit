// Danbooru's pages as the tool reads them, built after the real markup
// (danbooru.donmai.us, seen on 2026-12-20) with what the tool does not read
// left out and made-up tags. The unit tests put them into happy-dom
// (`showDanbooru`), and the browser tests' stand-in serves them at
// `https://danbooru.donmai.us/` (`tests/e2e/danbooru.ts`), so that both see
// the same page.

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

/** The posts each page lists. */
export const POST_IDS = [1001, 1002, 1003];

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** `<body>` with what the page says of the account, as Danbooru writes it. */
function body(user: DanbooruUser, page: "index" | "show"): string {
  const attributes: Record<string, string> = {
    lang: "en",
    class: `c-posts a-${page} flex flex-col`,
    "data-controller": "posts",
    "data-action": page,
    "data-layout": "sidebar",
    "data-current-user-id": user ? String(user.id) : "null",
    "data-current-user-name": user ? user.name : "Anonymous",
    "data-current-user-theme": "dark",
    "data-current-user-per-page": "20",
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

/** A post of the list, as Danbooru writes one, with a blank picture. */
function post(id: number, tags: string): string {
  const picture = `data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="150" height="180"><rect width="150" height="180" fill="#2b2d42"/></svg>',
  )}`;
  return `<article id="post_${id}" class="post-preview post-preview-fit-compact post-preview-180" data-id="${id}" data-tags="${escape(SIDEBAR_TAGS.join(" "))}" data-rating="g" data-flags="" data-score="3">
  <div class="post-preview-container">
    <a class="post-preview-link" draggable="false" href="/posts/${id}?q=${encodeURIComponent(tags)}">
      <picture><img src="${picture}" width="150" height="180" class="post-preview-image" alt="post #${id}" draggable="false"></picture>
    </a>
  </div>
</article>`;
}

/**
 * The few colours and buttons of Danbooru's dark theme that the tool's own
 * styles take, so that what is drawn in the stand-in can be looked at.
 */
const STYLE = `<style>
  :root {
    --body-background-color: #222330; --text-color: #e8e8ec; --muted-text-color: #9192a7;
    --link-color: #009be6; --form-input-border-color: #777892; --form-input-background: #2c2d3f;
    --default-border-color: #3a3b4f; --subnav-menu-background-color: #2c2d3f;
    --button-primary-background-color: #009be6; --button-text-color: #fff;
    --success-color: #35c64a; --error-color: #ff5a5b;
    --notice-info-background: #2c2d3f; --notice-info-border-color: #3a3b4f;
    --notice-error-background: #4a2020; --notice-error-border-color: #c00004;
    --chip-yellow-background-color: #4a3f10; --chip-yellow-border-color: #ead084;
  }
  body { margin: 0; background: var(--body-background-color); color: var(--text-color); font: 14px sans-serif; }
  a { color: var(--link-color); }
  #page { margin: 1rem 2rem; }
  .sidebar-container { display: flex; gap: 0.75rem; }
  #sidebar { width: 15rem; }
  .button-primary { background: var(--button-primary-background-color); color: #fff; border: 0; border-radius: 4px; padding: 0.25rem 0.75rem; }
  .button-outline-primary { background: none; color: var(--link-color); border: 1px solid var(--link-color); border-radius: 4px; padding: 0.25rem 0.75rem; }
</style>`;

function page(title: string, user: DanbooruUser, kind: "index" | "show", main: string) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escape(title)} | Danbooru</title>
  <meta name="csrf-param" content="authenticity_token">
  <meta name="csrf-token" content="the csrf token of the test">
  ${STYLE}
</head>
${body(user, kind)}
<header id="top"><nav id="nav"><a href="/posts">Posts</a></nav></header>
<div id="page" class="relative flex-1 mx-8 mt-4 sm:mx-2 sm:mt-2">
${main}
</div>
</body>
</html>`;
}

/** The posts page: the list of a search, `/` and `/posts?tags=…`. */
export function postsPage({
  tags = "",
  user = DANBOORU_USER,
}: { tags?: string; user?: DanbooruUser } = {}): string {
  return page(
    tags || "Posts",
    user,
    "index",
    `<div id="c-posts"><div id="a-index">
  <div class="sidebar-container flex sm:flex-col gap-3">
    <aside id="sidebar" class="flex-0 break-words sm:order-2">
      ${searchBox(tags)}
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
            ${POST_IDS.map((id) => post(id, tags)).join("\n")}
          </div>
        </div>
        <div class="paginator numbered-paginator mt-8 mb-4 space-x-2 flex justify-center items-center">
          <span class="paginator-prev" rel="prev">&lt;</span>
          <span class="paginator-current font-bold">1</span>
          <a class="paginator-page desktop-only" href="/posts?page=2&amp;tags=${encodeURIComponent(tags)}">2</a>
          <a class="paginator-next" rel="next" href="/posts?page=2&amp;tags=${encodeURIComponent(tags)}">&gt;</a>
        </div>
      </div>
    </section>
  </div>
</div></div>`,
  );
}

/** A post's page, `/posts/<id>`: the search, and the post's tags by category. */
export function postPage({
  id = POST_IDS[0] ?? 1,
  tags = "",
  user = DANBOORU_USER,
}: { id?: number; tags?: string; user?: DanbooruUser } = {}): string {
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
  );
}

/**
 * Put a page of `postsPage` or `postPage` into the document of a unit test,
 * in place of what it held: its head, and its body with its attributes. The
 * body stays the same element, which Testing Library's `screen` looks in.
 */
export function showDanbooru(html: string): void {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const imported = (parent: Node) =>
    [...parent.childNodes].map((node) => document.importNode(node, true));
  document.head.replaceChildren(...imported(parsed.head));
  for (const name of document.body.getAttributeNames())
    document.body.removeAttribute(name);
  for (const { name, value } of parsed.body.attributes)
    document.body.setAttribute(name, value);
  document.body.replaceChildren(...imported(parsed.body));
  document.documentElement.className = "";
}
