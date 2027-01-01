// The five sites of Shoko nHanced, as its unit tests (`showPage`) and its
// browser tests (`tests/e2e/anime-sites.ts`) have them: a page of a series or
// an episode on each, with what the tool reads of it and little else, and
// what AniList's API answers. After what was seen of them on 2027-01-01, but
// for AniDB's page, which shows a script a check for bots: what it says is
// made up, and the tool reads its address alone. Every series is made up. It
// needs no test runner.

const page = (title: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`;

const escaped = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");

/** A page of AniDB's. */
export const anidbPage = (): string => page("AniDB", "<h1>Anime: a made-up one</h1>");

/** An anime's page of MyAnimeList's, which says who it is for. */
export const malPage = (rating: string | null): string =>
  page(
    "A made-up one - MyAnimeList.net",
    `<h1 class="title-name">A made-up one</h1><div class="leftside">
      <div class="spaceit_pad"><span class="dark_text">Episodes:</span> 3</div>
      ${rating === null ? "" : `<div class="spaceit_pad"><span class="dark_text">Rating:</span>\n  ${escaped(rating)}\n  </div>`}
    </div>`,
  );

/** An episode's page of hanime.tv's: its heading, and the other titles in an `<h3>` each. */
export const hanimePage = (heading: string, titles: readonly string[] = []): string =>
  page(
    `Watch ${escaped(heading)}`,
    `<h1>${escaped(heading)}</h1>
    <section>${titles.map((title) => `<h3><span>${escaped(title)}</span></h3>`).join("")}</section>
    <h3>Comments</h3><h3><svg></svg><span>More like this</span></h3>`,
  );

/** An episode's page of hstream.moe's, whose heading leads to its series. */
export const hstreamPage = (series: string, heading: string, japanese = ""): string =>
  page(
    escaped(heading),
    `<p>A line over it.</p><div><h1><a href="https://hstream.moe/hentai/${series}">${escaped(heading)}</a></h1>
    <p class="mt-2 text-sm">${escaped(japanese)}</p></div><p>What it is about.</p>`,
  );

/**
 * AniList's page: nothing, and a script that draws what the address says and
 * goes to another page without a load where a link of its own is clicked, as
 * its app does.
 */
export const anilistPage = (): string =>
  page("AniList", `<div id="app"></div><script>${goingOn("")}</script>`);

/** What is on a page of an app that goes on without a load, by its path. */
export type Drawn = Record<string, { body: string; links: string[] }>;

/** A page of an app that goes from one of `pages` to the next without a load. */
export const appPage = (pages: Drawn): string =>
  page(
    "An app",
    `<div id="app"></div><script>${goingOn(JSON.stringify(pages).replaceAll("<", "\\u003c"))}</script>`,
  );

/**
 * The script of an app that goes on without a load: it writes the address
 * anew, and draws the page a moment later, as it asks its server first.
 */
const goingOn = (pages: string): string => `
  const pages = ${pages || "null"};
  const app = document.getElementById("app");
  const draw = () => {
    const drawn = pages && pages[location.pathname];
    app.innerHTML = drawn ? drawn.body : "<h1>" + location.pathname + "</h1>";
    for (const href of drawn ? drawn.links : ["/anime/700001/Neko-to-Denchi/", "/anime/700002/Regular/", "/home"]) {
      const link = document.createElement("a");
      link.href = link.textContent = href;
      app.append(" ", link);
    }
  };
  addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (!link || new URL(link.href).origin !== location.origin) return;
    event.preventDefault();
    history.pushState(null, "", link.href);
    setTimeout(draw, 50);
  });
  addEventListener("popstate", () => setTimeout(draw, 50));
  draw();`;

/** What AniList says of a number: the one on MyAnimeList, and whether it is for adults. */
export type OnAniList = { idMal: number | null; isAdult: boolean };

/** What the stand-in AniList knows: a series of Shoko's, a regular one, and one without the other number. */
export const ON_ANILIST: Readonly<Record<number, OnAniList>> = {
  700001: { idMal: 80_001, isAdult: true },
  700002: { idMal: 80_999, isAdult: false },
  700003: { idMal: null, isAdult: true },
  700004: { idMal: 80_998, isAdult: true },
};

/** What AniList's API answers a request with `body`. */
export function anilistAnswer(
  body: string,
  known: Readonly<Record<number, OnAniList>> = ON_ANILIST,
): { status: number; body: string } {
  const { variables } = JSON.parse(body) as { variables: { id: number } };
  const media = known[variables.id];
  return media
    ? {
        status: 200,
        body: JSON.stringify({ data: { Media: { id: variables.id, ...media } } }),
      }
    : {
        status: 404,
        body: JSON.stringify({
          errors: [{ message: "Not Found.", status: 404 }],
          data: { Media: null },
        }),
      };
}
