import { afterEach, describe, expect, it } from "vitest";
import { standInPixiv } from "../../../../test/pixiv";
import { feedItem, PIXIV_FEED_PATH, rankingItem } from "../../../../test/pixiv-list";
import { showPixiv } from "../../../../test/pixiv-page";
import { PIXIV_FEED, pixivPicture, type PixivWork } from "../../../../test/pixiv-works";
import {
  currentPage,
  firstPicture,
  heartOf,
  languageOf,
  pageLink,
  placeIn,
  samePage,
  thumbnailOf,
  thumbnails,
  workOf,
} from "./list";

const [FIRST, SECOND, THIRD] = PIXIV_FEED[0] as [PixivWork, PixivWork, PixivWork];

const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

/** The followed feed, at `path`. */
function onFeed(
  path = PIXIV_FEED_PATH,
  { signedIn = true, bookmarked = [] as number[] } = {},
) {
  stops.push(showPixiv(standInPixiv({ bookmarked }), { path, signedIn }));
}

const works = () => thumbnails().map(workOf);
const show = (html: string) => {
  document.body.innerHTML = html;
};
const find = (selector: string) => document.querySelector(selector) as HTMLElement;

describe("a work's first picture, by its thumbnail's address", () => {
  const guessed = (src: string, id = "153892982") => {
    show(`<a href="/artworks/${id}"><img src="${src}"></a>`);
    return firstPicture(find("a"), id);
  };
  const at = "img/2026/12/30/00/00/30/153892982";
  const picture = `https://i.pximg.net/img-master/${at}_p0_master1200.jpg`;

  it.each([
    ["cut by pixiv", `c/250x250_80_a2/img-master/${at}_p0_square1200.jpg`, picture],
    [
      "cut by the artist",
      `c/250x250_80_a2/custom-thumb/${at}_p0_custom1200.jpg`,
      picture,
    ],
    ["the ranking's", `c/480x960/img-master/${at}_p0_master1200.jpg`, picture],
    [
      "a ugoira's",
      `c/480x960/img-master/${at}_master1200.jpg`,
      `https://i.pximg.net/img-master/${at}_master1200.jpg`,
    ],
  ])("is worked out from one that is %s", (_, path, expected) => {
    expect(guessed(`https://i.pximg.net/${path}`)).toBe(expected);
  });

  it("is what pixiv says of the works of the feed and of the ranking", () => {
    onFeed();
    const feed = (PIXIV_FEED[0] ?? []).map((work) => pixivPicture(work));
    const all = () =>
      thumbnails().map((link) => firstPicture(link, workOf(link) ?? ""));
    expect(all()).toEqual(feed);
    show((PIXIV_FEED[0] ?? []).map((work, rank) => rankingItem(work, rank)).join(""));
    expect(all()).toEqual(feed);
  });

  it("is none of another image, another work, another server, or a thumbnail without a picture", () => {
    for (const src of [
      `https://i.pximg.net/c/250x250_80_a2/img-master/${at}_p1_square1200.jpg`,
      `https://i.pximg.net/c/250x250_80_a2/img-master/${at.replace("982", "983")}_p0_square1200.jpg`,
      `https://i.example.net/c/250x250_80_a2/img-master/${at}_p0_square1200.jpg`,
      "https://s.pximg.net/common/images/limit_unknown_360.png",
      "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
    ])
      expect(guessed(src)).toBeNull();
    show('<a href="/artworks/153892982" data-ga4-label="thumbnail_link"></a>');
    expect(firstPicture(find("a"), "153892982")).toBeNull();
  });
});

describe("the thumbnails of a page", () => {
  it("are the links that hold a work's picture, in the page's order", () => {
    onFeed();
    expect(works()).toEqual(PIXIV_FEED[0]?.map(({ id }) => String(id)));
  });

  it("are there before pixiv has put their pictures in, where it labels them", () => {
    onFeed();
    for (const image of document.querySelectorAll("img")) image.remove();
    expect(works()).toHaveLength(4);
  });

  it("are the ranking's too, which labels none, and never a title", () => {
    show(
      `<ul>${[FIRST, SECOND].map((work, at) => rankingItem(work, at + 1)).join("")}</ul>`,
    );
    expect(works()).toEqual(["9101", "9102"]);
  });

  it("are no novels, no other site's, and no artist's", () => {
    show(`
      <a data-ga4-label="thumbnail_link" href="/novel/show.php?id=1"><img></a>
      <a href="https://www.example.org/artworks/5"><img></a>
      <a href="/en/users/70000001"><img></a>
      <a href="/zh-tw/artworks/77"><img></a>`);
    expect(works()).toEqual(["77"]);
  });

  it("have a work once where two links to it stand together", () => {
    show(`
      <a href="/artworks/5"><img></a><a href="/artworks/5"><img></a>
      <a href="/artworks/6"><img></a><a href="/artworks/5"><img></a>`);
    expect(works()).toEqual(["5", "6", "5"]);
  });
});

describe("what the pointer rests on", () => {
  it("is a work's picture, and neither its title nor pixiv's heart on it", () => {
    onFeed();
    const item = find("li.sc-item");

    expect(thumbnailOf(item.querySelector("img") as Element)).toBe(thumbnails()[0]);
    for (const other of [
      '[data-ga4-label="title_link"]',
      '[data-ga4-label="bookmark_button"] svg',
      'a[href^="/en/users/"]',
    ])
      expect(thumbnailOf(item.querySelector(other) as Element), `${other}`).toBeNull();
  });
});

describe("the place of the work shown", () => {
  it("is its thumbnail's, as pixiv adds works before it or draws them anew", () => {
    onFeed();
    const list = thumbnails();
    const shown = { link: list[1] as HTMLAnchorElement, id: "9102", index: 1 };
    expect(placeIn(list, shown)).toBe(1);

    find("ul").insertAdjacentHTML("afterbegin", feedItem({ ...FIRST, id: 9999 }));
    expect(placeIn(thumbnails(), shown)).toBe(2);

    // Drawn anew: other links to the same works.
    find("ul").innerHTML = find("ul").innerHTML;
    expect(placeIn(thumbnails(), shown)).toBe(2);
  });

  it("is where the work stood, once it is gone from the list", () => {
    onFeed();
    const list = thumbnails();
    const shown = { link: list[3] as HTMLAnchorElement, id: "9104", index: 3 };
    shown.link.closest("li")?.remove();
    expect(placeIn(thumbnails(), shown)).toBe(2);
    expect(placeIn([], shown)).toBe(-1);
  });
});

describe("pixiv's heart on a thumbnail", () => {
  it("is the button beside it, red where the work is bookmarked", () => {
    onFeed(undefined, { bookmarked: [SECOND.id] });
    const [first, second] = thumbnails() as [HTMLAnchorElement, HTMLAnchorElement];

    expect(heartOf(first, "9101")).toEqual({
      button: first.closest("li")?.querySelector("button"),
      full: false,
    });
    expect(heartOf(second, "9102")?.full).toBe(true);
  });

  it("is found where the label is on the block around it, as signed out", () => {
    onFeed(undefined, { signedIn: false });
    expect(heartOf(thumbnails()[0] as Element, "9101")?.button).toBe(
      find("li.sc-item button"),
    );
  });

  it("is never another work's", () => {
    onFeed();
    find("li.sc-item .sc-heart").remove();
    expect(heartOf(thumbnails()[0] as Element, "9101")).toBeNull();

    // The ranking names the work on the heart.
    show(rankingItem(THIRD, 1).replace("illust/9103", "illust/1"));
    expect(heartOf(thumbnails()[0] as Element, "9103")).toBeNull();
    show(rankingItem(THIRD, 1, true));
    expect(heartOf(thumbnails()[0] as Element, "9103")?.full).toBe(true);
  });
});

describe("pixiv's pager", () => {
  const to = (step: 1 | -1) => pageLink(step)?.getAttribute("href") ?? null;

  it("leads to the next page and the previous one, and nowhere at its ends", () => {
    onFeed();
    expect(currentPage()).toBe(1);
    expect(to(1)).toBe(`${PIXIV_FEED_PATH}?p=2`);
    expect(to(-1)).toBeNull();

    onFeed(`${PIXIV_FEED_PATH}?p=2`);
    expect(currentPage()).toBe(2);
    expect(to(1)).toBeNull();
    expect(to(-1)).toBe(`${PIXIV_FEED_PATH}?p=1`);
  });

  it("is of this list alone, whichever language its links are under", () => {
    window.happyDOM.setURL(
      "https://www.pixiv.net/en/tags/%E6%B5%B7/artworks?mode=safe&p=3",
    );
    show(`
      <nav><a href="/en/tags/%E5%B1%B1/artworks?p=4">another tag's</a></nav>
      <a href="/en/tags/%E6%B5%B7/artworks?p=4">no pager's</a>
      <nav><a href="/en/tags/海/artworks?p=4">without the mode</a>
           <a href="/tags/海/artworks?mode=safe&amp;p=4">the next</a>
           <a href="/tags/海/artworks?mode=safe&amp;p=2" aria-disabled="true">off</a></nav>`);
    expect(pageLink(1)?.textContent).toBe("the next");
    expect(pageLink(-1)).toBeNull();
  });

  it("is none where a list has no pages", () => {
    window.happyDOM.setURL("https://www.pixiv.net/ranking.php");
    show(rankingItem(FIRST, 1));
    expect(currentPage()).toBeNull();
  });
});

it("knows a page under a language as the same page", () => {
  const page = (path: string) => ({ pathname: path });
  expect(samePage(page("/en/users/5/artworks"), page("/users/5/artworks/"))).toBe(true);
  expect(samePage(page("/zh-tw/ranking.php"), page("/ranking.php"))).toBe(true);
  expect(samePage(page("/users/5/artworks"), page("/users/6/artworks"))).toBe(false);
});

it("takes the language from a thumbnail's own address", () => {
  show('<a href="/en/artworks/5"></a><a href="/artworks/5"></a>');
  expect([...document.querySelectorAll("a")].map(languageOf)).toEqual(["/en", ""]);
});
