import { describe, expect, it } from "vitest";
import { accountsOf, type Artist, otherNamesOf, readArtists } from "./artist";

const open = (...urls: string[]) => urls.map((url) => ({ url, isActive: true }));
const closed = (...urls: string[]) => urls.map((url) => ({ url, isActive: false }));

/** The accounts as the card has them: "site: name", and "(closed)". */
const lines = (urls: Parameters<typeof accountsOf>[0]) =>
  accountsOf(urls).map(
    ({ site, name, isActive }) => `${site}: ${name}${isActive ? "" : " (closed)"}`,
  );

describe("the accounts of an artist", () => {
  it("shows an account Danbooru has by its name and by its number once, by its name", () => {
    expect(
      accountsOf(
        open(
          "https://x.com/i/user/9200",
          "https://x.com/Painter_One",
          "https://www.pixiv.net/fanbox/creator/9100",
          "https://painter-one.fanbox.cc",
          "https://www.pixiv.net/stacc/painter-one",
          "https://www.pixiv.net/users/9100",
        ),
      ),
    ).toEqual([
      {
        site: "Twitter",
        name: "@Painter_One",
        url: "https://x.com/Painter_One",
        isActive: true,
      },
      {
        // By the name of its stacc, at the artist's page, which the number's is.
        site: "pixiv",
        name: "painter-one",
        url: "https://www.pixiv.net/users/9100",
        isActive: true,
      },
      {
        site: "Fanbox",
        name: "painter-one",
        url: "https://painter-one.fanbox.cc/",
        isActive: true,
      },
    ]);
  });

  it("shows one written in several ways once", () => {
    expect(
      lines(
        open(
          "https://twitter.com/Painter_One",
          "https://x.com/painter_one/",
          "http://mobile.twitter.com/painter_one",
          "https://www.pixiv.net/member.php?id=9100",
          "https://www.pixiv.net/en/users/9100",
          "https://www.fanbox.cc/@painter-one",
          "https://painter-one.fanbox.cc/",
          "http://www.painter.example/gallery/",
          "https://painter.example/gallery",
        ),
      ),
    ).toEqual([
      "Twitter: @Painter_One",
      "pixiv: ID 9100",
      "Fanbox: painter-one",
      "painter.example: gallery",
    ]);
  });

  it("shows both where it cannot be told which are one", () => {
    expect(
      lines(
        open(
          "https://x.com/painter_one",
          "https://x.com/painter_two",
          "https://x.com/i/user/9200",
        ),
      ),
    ).toEqual(["Twitter: @painter_one", "Twitter: @painter_two", "Twitter: ID 9200"]);
    // The number may be another account than the one that was closed.
    expect(
      lines([
        ...closed("https://x.com/painter_old"),
        ...open("https://x.com/i/user/9200"),
      ]),
    ).toEqual(["Twitter: ID 9200", "Twitter: @painter_old (closed)"]);
  });

  it("has Twitter, pixiv and Fanbox first, the others by name, the closed last", () => {
    expect(
      lines([
        ...closed("https://x.com/painter_old", "https://atelier.example/one"),
        ...open(
          "https://www.youtube.com/@painter",
          "https://painter.example",
          "https://painter.tumblr.com",
          "https://nijie.info/members.php?id=77",
          "https://bsky.app/profile/painter.example",
          "https://www.deviantart.com/painter/gallery",
          "https://painter-one.fanbox.cc",
          "https://www.pixiv.net/users/9100",
          "https://x.com/painter_one",
        ),
      ]),
    ).toEqual([
      "Twitter: @painter_one",
      "pixiv: ID 9100",
      "Fanbox: painter-one",
      "Bluesky: painter.example",
      "DeviantArt: painter",
      "Nijie: ID 77",
      "painter.example: Home page",
      "Tumblr: painter",
      "YouTube: @painter",
      "Twitter: @painter_old (closed)",
      "atelier.example: one (closed)",
    ]);
  });

  it("names an account after itself, not after a word of its address", () => {
    expect(
      lines(
        open(
          "https://seiga.nicovideo.jp/user/illust/3500",
          "https://www.instagram.com/uid/6600",
          "https://painter.newgrounds.com/",
          "https://pawoo.net/web/accounts/5600",
          "https://sketch.pixiv.net/@painter",
          "https://www.tumblr.com/blog/view/painter",
          "https://www.weibo.com/n/painter",
          "https://xfolio.jp/portfolio/painter",
        ),
      ),
    ).toEqual([
      "Instagram: ID 6600",
      "Newgrounds: painter",
      "Niconico: ID 3500",
      "Pawoo: ID 5600",
      "pixiv Sketch: @painter",
      "Tumblr: painter",
      "Weibo: painter",
      "Xfolio: painter",
    ]);
  });

  it("counts an account that is open at one address as open", () => {
    expect(
      lines([
        ...closed("https://twitter.com/painter_one"),
        ...open("https://x.com/painter_one"),
      ]),
    ).toEqual(["Twitter: @painter_one"]);
  });

  it("passes over what is no address of the web, and takes no look-alike for a site", () => {
    expect(
      lines(
        open(
          // oxlint-disable-next-line no-script-url -- what must become no link
          "javascript:alert(1)",
          "data:text/html,hello",
          "ftp://painter.example/",
          "painter one",
          "https://x.com.painter.example/one",
          "https://notpixiv.net/users/1",
        ),
      ),
    ).toEqual(["notpixiv.net: users/1", "x.com.painter.example: one"]);
  });
});

describe("reading the artists of an answer", () => {
  it("takes what the card shows, and passes over what is no artist", () => {
    expect(
      readArtists([
        {
          name: "painter_one",
          other_names: ["Painter_One", "p1", 4],
          is_deleted: false,
          is_banned: true,
          tag: { post_count: 445 },
          urls: [{ url: "https://x.com/one", is_active: false }, { url: null }, null],
        },
        { name: "painter_two" },
        { id: 3 },
        "no artist",
      ]),
    ).toEqual([
      {
        name: "painter_one",
        otherNames: ["Painter_One", "p1"],
        isDeleted: false,
        isBanned: true,
        postCount: 445,
        urls: [{ url: "https://x.com/one", isActive: false }],
      },
      {
        name: "painter_two",
        otherNames: [],
        isDeleted: false,
        isBanned: false,
        postCount: null,
        urls: [],
      },
    ]);
    expect(readArtists({ success: false })).toBeNull();
  });

  it("says the other names as they are read, without the card's own", () => {
    const [artist] = readArtists([
      {
        name: "painter_one",
        other_names: ["Painter_One", "painter_one_", "one_p", "One_P"],
      },
    ]) as [Artist];
    expect(otherNamesOf(artist)).toEqual(["One P"]);
  });
});
