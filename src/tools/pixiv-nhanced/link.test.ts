import { describe, expect, it } from "vitest";
import { isWorkId, workLink, workOfPath } from "./link";

describe("a work's link", () => {
  it("is the work's own page on pixiv, or the same page on phixiv", () => {
    expect(workLink("www.pixiv.net", "9001")).toBe(
      "https://www.pixiv.net/artworks/9001",
    );
    expect(workLink("www.phixiv.net", 9001)).toBe(
      "https://www.phixiv.net/artworks/9001",
    );
  });
});

describe("the link of an image of a work", () => {
  it("is phixiv's own, or the place on pixiv's page, from the second image on", () => {
    expect(workLink("www.phixiv.net", "9001", 4)).toBe(
      "https://www.phixiv.net/artworks/9001/4",
    );
    expect(workLink("www.pixiv.net", "9001", 4)).toBe(
      "https://www.pixiv.net/artworks/9001#4",
    );
  });

  it("is the work's own for its first image", () => {
    expect(workLink("www.phixiv.net", "9001", 1)).toBe(
      "https://www.phixiv.net/artworks/9001",
    );
    expect(workLink("www.pixiv.net", "9001", 1)).toBe(
      "https://www.pixiv.net/artworks/9001",
    );
  });
});

describe("the work an address of pixiv's is of", () => {
  it("is read from the work's page, under a language too", () => {
    const paths = [
      "/artworks/9001",
      "/artworks/9001/",
      "/en/artworks/9001",
      "/ja/artworks/9001",
      "/zh-tw/artworks/9001",
      "/es-419/artworks/9001",
    ];
    expect(paths.map(workOfPath)).toEqual(paths.map(() => "9001"));
  });

  it("is no work's where the address is of something else", () => {
    const paths = [
      "/artworks/",
      "/artworks/0",
      "/artworks/9001/edit",
      "/artworks/nine",
      "/en/users/70000001",
      "/bookmark_add.php",
      "/english/artworks/9001",
      "/en/en/artworks/9001",
      "https://www.pixiv.net/artworks/9001",
    ];
    expect(paths.map(workOfPath)).toEqual(paths.map(() => null));
  });
});

describe("a work's id", () => {
  it("is its digits, as text, and never 0", () => {
    expect(["1", "9001", "1234567890123456"].every(isWorkId)).toBe(true);
    const others = ["0", "09001", "", "9001a", "12345678901234567", 9001, null];
    expect(others.some(isWorkId)).toBe(false);
  });
});
