import { describe, expect, it } from "vitest";
import { searchOfXPost, shareLink, sourceKind } from "./source";

describe("where a post's source is", () => {
  it.each([
    ["https://x.com/made_up_artist/status/1870000000000000001", "made_up_artist"],
    ["https://twitter.com/made_up_artist/status/1870000000000000001", "made_up_artist"],
    [
      "https://x.com/made_up_artist/status/1870000000000000001/photo/1",
      "made_up_artist",
    ],
    ["https://x.com/i/status/1870000000000000001", null],
    ["https://x.com/i/web/status/1870000000000000001", null],
    ["https://twitter.com/i/web/status/1870000000000000001", null],
  ])("is a post on X at %s", (source, user) => {
    expect(sourceKind({ source, pixiv_id: null })).toEqual({
      kind: "x",
      user,
      id: "1870000000000000001",
    });
  });

  it.each([
    "https://i.pximg.net/img-original/img/2026/12/22/00/00/00/9001_p0.png",
    "https://www.pixiv.net/artworks/9001",
    "https://www.pixiv.net/en/artworks/9001",
    "https://www.pixiv.net/member_illust.php?mode=medium&illust_id=9001",
  ])("is a work on pixiv, by its pixiv_id, at %s", (source) => {
    expect(sourceKind({ source, pixiv_id: 9001 })).toEqual({ kind: "pixiv", id: 9001 });
  });

  it.each([
    ["the fourth", "https://i.pximg.net/img-original/img/2026/12/22/9001_p3.jpg", 4],
    [
      "the eleventh",
      "https://i.pximg.net/img-original/img/2026/12/22/9001_p10.png",
      11,
    ],
  ])("is %s image of the work where it is the file of that", (_, source, image) => {
    expect(sourceKind({ source, pixiv_id: 9001 })).toEqual({
      kind: "pixiv",
      id: 9001,
      image,
    });
  });

  it.each([
    ["a file of another work", "https://i.pximg.net/img-original/img/2026/8001_p3.jpg"],
    [
      "a file whose work ends the same",
      "https://i.pximg.net/img-original/19001_p3.jpg",
    ],
    ["a file elsewhere", "https://example.org/9001_p3.jpg"],
    ["a look-alike host", "https://notpximg.net/9001_p3.jpg"],
    ["a ugoira's file", "https://i.pximg.net/img-original/img/2026/9001_ugoira0.jpg"],
  ])("is the work alone for %s", (_, source) => {
    expect(sourceKind({ source, pixiv_id: 9001 })).toEqual({ kind: "pixiv", id: 9001 });
  });

  it.each([
    ["a picture of X's with no post", "https://pbs.twimg.com/media/made-up.jpg"],
    ["a profile on X", "https://x.com/made_up_artist"],
    ["a look-alike host", "https://x.com.example.org/made_up_artist/status/1"],
    ["another site", "https://bsky.app/profile/made-up.example/post/3k"],
    ["no address", "made up by hand"],
    ["nothing", ""],
  ])("is elsewhere for %s", (_, source) => {
    expect(sourceKind({ source, pixiv_id: null })).toEqual({ kind: "other" });
  });

  it("is elsewhere for a pixiv_id that is no work's", () => {
    expect(sourceKind({ source: "", pixiv_id: 0 })).toEqual({ kind: "other" });
  });
});

describe("the link a share copies", () => {
  const COPIED = "https://example.org/copied";

  const HOSTS = { x: "x.com", pixiv: "www.pixiv.net" } as const;

  it("is the post on X at Twitter nHanced's address", () => {
    expect(
      shareLink(
        { kind: "x", user: "made_up_artist", id: "7" },
        { ...HOSTS, x: "fixvx.com" },
        COPIED,
      ),
    ).toBe("https://fixvx.com/made_up_artist/status/7");
    expect(shareLink({ kind: "x", user: null, id: "7" }, HOSTS, COPIED)).toBe(
      "https://x.com/i/status/7",
    );
  });

  it("is the work on pixiv at Pixiv nHanced's address", () => {
    expect(shareLink({ kind: "pixiv", id: 9001 }, HOSTS, COPIED)).toBe(
      "https://www.pixiv.net/artworks/9001",
    );
    expect(
      shareLink(
        { kind: "pixiv", id: 9001 },
        { x: "fixupx.com", pixiv: "www.phixiv.net" },
        COPIED,
      ),
    ).toBe("https://www.phixiv.net/artworks/9001");
  });

  it("is the image of the work the post is, at both addresses", () => {
    const fourth = { kind: "pixiv", id: 9001, image: 4 } as const;
    expect(shareLink(fourth, HOSTS, COPIED)).toBe(
      "https://www.pixiv.net/artworks/9001#4",
    );
    expect(shareLink(fourth, { ...HOSTS, pixiv: "www.phixiv.net" }, COPIED)).toBe(
      "https://www.phixiv.net/artworks/9001/4",
    );
  });

  it("is the source as the copy button copies it, elsewhere", () => {
    expect(shareLink({ kind: "other" }, HOSTS, COPIED)).toBe(COPIED);
  });
});

describe("the search for a post on Twitter", () => {
  it("goes by the post's number, whatever host and poster the source names", () => {
    const url = new URL(searchOfXPost("1870000000000000001"));
    expect(url.origin + url.pathname).toBe("https://danbooru.donmai.us/posts");
    expect([...url.searchParams]).toEqual([
      ["tags", "source:*/status/1870000000000000001*"],
    ]);
  });
});
