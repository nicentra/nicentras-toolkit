import { describe, expect, it } from "vitest";
import contentScript from "../../entrypoints/shoko-nhanced.content";
import { hanimePage, hstreamPage, malPage } from "../../test/anime-sites";
import { showPage } from "../../test/show-page";
import { SAYS_NOTHING, SITE_ORIGINS, SITES, subjectOf } from "./sites";

/** What the entry of the site `id` reads of a page. */
function says(id: string, html: string) {
  showPage(html);
  return SITES.find((site) => site.id === id)?.says?.(document);
}

describe("the table of the sites", () => {
  it("has the sites that the content script runs on, and no other", () => {
    expect(contentScript.matches).toEqual(SITE_ORIGINS);
  });

  it("knows no look-alike of them", () => {
    for (const url of [
      "http://anidb.net/anime/12",
      "https://anidb.net.example.org/anime/12",
      "https://example.org/https://anidb.net/anime/12",
    ])
      expect(subjectOf({ ...SAYS_NOTHING, url })).toBeNull();
  });
});

describe("what a page says", () => {
  it("is who the series is for, on MyAnimeList", () => {
    expect(says("mal", malPage("Rx - Hentai"))).toEqual({ rating: "Rx - Hentai" });
    expect(says("mal", malPage("R - 17+ (violence & profanity)"))).toEqual({
      rating: "R - 17+ (violence & profanity)",
    });
    expect(says("mal", malPage(null))).toEqual({ rating: null });
  });

  it("is its heading and the other titles, on hanime.tv", () => {
    expect(
      says("hanime", hanimePage("Neko to Denchi 1", ["猫と電池", "고양이"])),
    ).toEqual({
      heading: "Neko to Denchi 1",
      titles: ["猫と電池", "고양이"],
    });
  });

  it("is its heading, where that leads, and the Japanese title, on hstream.moe", () => {
    expect(
      says(
        "hstream",
        hstreamPage("neko-to-denchi-s2", "Neko to Denchi! 2 - 1", "猫と電池"),
      ),
    ).toEqual({
      heading: "Neko to Denchi! 2 - 1",
      headingLink: "https://hstream.moe/hentai/neko-to-denchi-s2",
      titles: ["猫と電池"],
    });
  });
});
