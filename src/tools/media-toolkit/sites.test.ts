import { describe, expect, it } from "vitest";
import { isOfSite, originsFor, siteOf } from "./sites";

describe("a site is written as the app writes one", () => {
  it.each([
    ["onlyfans.com", "onlyfans.com"],
    ["  OnlyFans.COM ", "onlyfans.com"],
    ["www.patreon.com", "patreon.com"],
    ["https://www.youtube.com/watch?v=something", "youtube.com"],
    ["music.youtube.com", "music.youtube.com"],
    ["example.com.", "example.com"],
    ["localhost", "localhost"],
    ["bücher.example", "xn--bcher-kva.example"],
  ])("%j is %j", (typed, site) => {
    expect(siteOf(typed)).toBe(site);
  });

  it.each([
    [""],
    ["   "],
    ["not a site"],
    ["under_score.com"],
    ["-dash.com"],
    ["http://[::1]/"],
  ])("%j is none", (typed) => {
    expect(siteOf(typed)).toBeNull();
  });
});

describe("a host is of a site where it is the site or below it", () => {
  it.each([
    ["onlyfans.com", "onlyfans.com", true],
    [".onlyfans.com", "onlyfans.com", true],
    ["www.onlyfans.com", "onlyfans.com", true],
    [".cdn.onlyfans.com", "onlyfans.com", true],
    ["notonlyfans.com", "onlyfans.com", false],
    ["onlyfans.com.example", "onlyfans.com", false],
    ["com", "onlyfans.com", false],
    ["onlyfans.com", "www.onlyfans.com", false],
  ])("%s of %s: %s", (host, site, of) => {
    expect(isOfSite(host, site)).toBe(of);
  });
});

it("asks leave for the site and every host below it", () => {
  expect(originsFor("onlyfans.com")).toEqual(["*://*.onlyfans.com/*"]);
  expect(originsFor("127.0.0.1")).toEqual(["*://127.0.0.1/*"]);
});
