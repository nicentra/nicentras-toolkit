import { describe, expect, it } from "vitest";
import { postLink, statusOfPath } from "./link";

describe("a post's link", () => {
  it("is the post's own address on the host chosen", () => {
    const post = { user: "made_up_artist", id: "1870000000000000001" };
    expect(postLink("x.com", post)).toBe(
      "https://x.com/made_up_artist/status/1870000000000000001",
    );
    expect(postLink("fixupx.com", post)).toBe(
      "https://fixupx.com/made_up_artist/status/1870000000000000001",
    );
    expect(postLink("fixvx.com", post)).toBe(
      "https://fixvx.com/made_up_artist/status/1870000000000000001",
    );
  });

  it("goes by X's /i/ where the poster is not known", () => {
    expect(postLink("fixvx.com", { user: null, id: "42" })).toBe(
      "https://fixvx.com/i/status/42",
    );
  });
});

describe("the post an address of X's is of", () => {
  it("is read from the post's own address, with or without a slash at its end", () => {
    expect(statusOfPath("/made_up_artist/status/1870000000000000001")).toEqual({
      user: "made_up_artist",
      id: "1870000000000000001",
    });
    expect(statusOfPath("/Some_One/status/7/")).toEqual({ user: "Some_One", id: "7" });
  });

  it("is no post's where the address is of a part of it, or of no poster", () => {
    const paths = [
      "/made_up_artist/status/1/analytics",
      "/made_up_artist/status/1/photo/1",
      "/i/status/1",
      "/made_up_artist",
      "/a_name_far_too_long/status/1",
      "/made_up_artist/status/one",
      "https://x.com/made_up_artist/status/1",
    ];
    expect(paths.map(statusOfPath)).toEqual(paths.map(() => null));
  });
});
