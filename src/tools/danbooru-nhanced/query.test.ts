import { describe, expect, it } from "vitest";
import {
  canonicalQuery,
  describeDateRange,
  parseDateRange,
  parseQuery,
  serializeQuery,
  setTag,
  tokenize,
  type User,
  userOf,
} from "./query";

const OWNER: User = { id: "424242", name: "stand_in_owner", signedIn: true };
const NOBODY: User = { id: "", name: "Anonymous", signedIn: false };

describe("the tokens of a query", () => {
  it.each([
    ["spaces between tags", "  red_scarf   two_cats ", ["red_scarf", "two_cats"]],
    [
      "a group in parentheses is one token",
      "(red_scarf  ~two_cats) lighthouse",
      ["(red_scarf ~two_cats)", "lighthouse"],
    ],
    ["a negated group as well", "-(a b) c", ["-(a b)", "c"]],
    [
      "parentheses in a tag's name open no group",
      "harbor_(place) two_cats",
      ["harbor_(place)", "two_cats"],
    ],
    [
      "a tag with parentheses inside a group",
      "(harbor_(place) or lighthouse) x",
      ["(harbor_(place) or lighthouse)", "x"],
    ],
    ["a group left open runs to the end", "(a b", ["(a b"]],
  ])("%s", (_, query, tokens) => {
    expect(tokenize(query)).toEqual(tokens);
  });
});

describe("the bar's tokens", () => {
  it("reads the order, the ratings, the date and the favourites out of a query", () => {
    expect(
      parseQuery(
        "two_cats order:Score rating:g,s -rating:explicit date:2024-01-01.. fav:Stand_In_Owner",
        OWNER,
      ),
    ).toEqual({
      order: "score",
      fav: "fav",
      ratings: { g: 1, s: 1, q: 0, e: -1 },
      date: { mode: "from", from: "2024-01-01", to: "" },
      rest: ["two_cats"],
    });
  });

  it("leaves a second order, an unknown rating and a second date in the query", () => {
    const model = parseQuery(
      "order:rank order:score rating:g,x date:2024-01-01 date:2025-01-01",
      OWNER,
    );
    expect(model.order).toBe("rank");
    expect(model.ratings).toEqual({ g: 0, s: 0, q: 0, e: 0 });
    expect(model.date).toEqual({ mode: "on", from: "2024-01-01", to: "" });
    expect(model.rest).toEqual(["order:score", "rating:g,x", "date:2025-01-01"]);
  });

  it("reads favourites only of the account signed in", () => {
    expect(parseQuery("-fav:stand_in_owner", OWNER).fav).toBe("-fav");
    expect(parseQuery("fav:somebody_else", OWNER)).toMatchObject({
      fav: "",
      rest: ["fav:somebody_else"],
    });
    expect(parseQuery("fav:stand_in_owner", NOBODY)).toMatchObject({
      fav: "",
      rest: ["fav:stand_in_owner"],
    });
  });

  it("leaves a token beside `or` to the operator", () => {
    expect(parseQuery("rating:g or rating:s order:rank", OWNER)).toMatchObject({
      order: "rank",
      ratings: { g: 0, s: 0, q: 0, e: 0 },
      rest: ["rating:g", "or", "rating:s"],
    });
  });

  it.each([
    ["2024-03-01", { mode: "on", from: "2024-03-01", to: "" }],
    ["2024-03-01..", { mode: "from", from: "2024-03-01", to: "" }],
    [">=2024-03-01", { mode: "from", from: "2024-03-01", to: "" }],
    ["..2024-03-01", { mode: "until", from: "", to: "2024-03-01" }],
    ["<=2024-03-01", { mode: "until", from: "", to: "2024-03-01" }],
    [
      "2024-05-01..2024-03-01",
      { mode: "between", from: "2024-03-01", to: "2024-05-01" },
    ],
    ["yesterday", null],
    ["2024-3-1", null],
  ])("reads the date %s", (value, range) => {
    expect(parseDateRange(value)).toEqual(range);
  });

  it("says a range as the bar's date control shows it", () => {
    expect(describeDateRange({ mode: "until", from: "", to: "2024-03-01" })).toBe(
      "Until 2024-03-01",
    );
    expect(
      describeDateRange({ mode: "between", from: "2024-03-01", to: "2024-05-01" }),
    ).toBe("2024-03-01 – 2024-05-01");
  });
});

describe("the canonical form", () => {
  it("writes the bar's parts first, in one order, and the rest as it was", () => {
    expect(
      canonicalQuery(
        "two_cats date:>=2024-01-01 rating:general,explicit fav:stand_in_owner -rating:q order:SCORE",
        OWNER,
      ),
    ).toBe(
      "order:score fav:stand_in_owner rating:e,g -rating:q date:2024-01-01.. two_cats",
    );
  });

  it("writes the ratings in the old script's order, so saved searches still match", () => {
    expect(canonicalQuery("rating:g,s,q,e", OWNER)).toBe("rating:e,q,s,g");
  });

  it("writes no favourites where nobody is signed in", () => {
    const model = parseQuery("two_cats", NOBODY);
    model.fav = "fav";
    expect(serializeQuery(model, NOBODY)).toBe("two_cats");
  });

  it("keeps groups and quoted tags as they were", () => {
    expect(canonicalQuery('( a  ~b ) "c d" rating:s', OWNER)).toBe(
      'rating:s ( a ~b ) "c d"',
    );
  });
});

describe("a tag's + and −", () => {
  it("adds a tag at the end, and flips one the query has in its place", () => {
    const model = parseQuery("rating:g red_scarf -two_cats lighthouse", OWNER);
    setTag(model, "Two_Cats", false);
    expect(serializeQuery(model, OWNER)).toBe("rating:g red_scarf Two_Cats lighthouse");
    setTag(model, "red_scarf", true);
    setTag(model, "harbor_(place)", false);
    expect(serializeQuery(model, OWNER)).toBe(
      "rating:g -red_scarf Two_Cats lighthouse harbor_(place)",
    );
  });
});

describe("the account the page names", () => {
  it("reads it from the body, its spaces as underscores", () => {
    const body = document.createElement("body");
    Object.assign(body.dataset, {
      currentUserId: "7",
      currentUserName: "stand in owner",
      currentUserIsAnonymous: "false",
    });
    expect(userOf(body)).toEqual({ id: "7", name: "stand_in_owner", signedIn: true });
    body.dataset.currentUserIsAnonymous = "true";
    expect(userOf(body).signedIn).toBe(false);
  });
});
