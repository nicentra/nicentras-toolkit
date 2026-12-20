import { describe, expect, it } from "vitest";
import {
  buildQuery,
  CONTENT_COLUMNS,
  CONTENT_NAMESPACES,
  canonicalize,
  countQuery,
  namespaceOf,
  parseQuery,
  parseToken,
  scoredKeys,
  tagKey,
  tokenize,
} from "./query";

describe("a token", () => {
  it.each([
    ["a:xyz", { sign: "", ns: "a", value: "xyz", exact: false }],
    ['a:"xyz"', { sign: "", ns: "a", value: "xyz", exact: false }],
    ["a:xyz$", { sign: "", ns: "a", value: "xyz", exact: true }],
    ['a:"xyz"$', { sign: "", ns: "a", value: "xyz", exact: true }],
    ['a:"xyz$"', { sign: "", ns: "a", value: "xyz", exact: true }],
    ["artist:xyz", { sign: "", ns: "a", value: "xyz", exact: false }],
    [
      '-female:"big breasts"$',
      { sign: "-", ns: "f", value: "big breasts", exact: true },
    ],
    ["~LANG:korean", { sign: "~", ns: "l", value: "korean", exact: false }],
    ["series:touhou", { sign: "", ns: "p", value: "touhou", exact: false }],
    ["tag:rimjob", { sign: "", ns: "tag", value: "rimjob", exact: false }],
  ])("%s is read by its namespace's short form", (raw, read) => {
    expect(parseToken(raw)).toEqual({ raw, wildcard: false, ...read });
  });

  it.each([
    ["a plain word", "stockings"],
    ["a qualifier of the site's that is none of the script's", "uploader:someone"],
    ["a word that only looks like a namespace of the object's own", "constructor:x"],
  ])("has no namespace where it is %s", (_, raw) => {
    expect(parseToken(raw).ns).toBeNull();
  });

  it("is a wildcard where it holds * or %", () => {
    expect(parseToken("f:big*").wildcard).toBe(true);
    expect(parseToken("f:b%g").wildcard).toBe(true);
  });

  it("keeps a lone quote as it is", () => {
    expect(parseToken('f:"').value).toBe('"');
  });

  it("knows every alias of the script's", () => {
    expect(
      [
        "artist",
        "char",
        "character",
        "cosplayer",
        "female",
        "circle",
        "group",
        "lang",
        "language",
        "location",
        "male",
        "other",
        "parody",
        "series",
        "reclass",
        "mixed",
        "tag",
        "title",
      ].map(namespaceOf),
    ).toEqual([
      "a",
      "c",
      "c",
      "cos",
      "f",
      "g",
      "g",
      "l",
      "l",
      "loc",
      "m",
      "o",
      "p",
      "p",
      "r",
      "x",
      "tag",
      "title",
    ]);
  });
});

describe("a query's tokens", () => {
  it("are split at white space, but not within quotes", () => {
    expect(
      tokenize('  f:"big breasts"$   -l:korean\tx:"a b c" ').map((token) => token.raw),
    ).toEqual(['f:"big breasts"$', "-l:korean", 'x:"a b c"']);
  });

  it("keep an unclosed quote's white space to the end", () => {
    expect(tokenize('f:"a b c').map((token) => token.raw)).toEqual(['f:"a b c']);
  });
});

describe("the canonical form", () => {
  it("is the sign, the short namespace, the value quoted and $", () => {
    expect(canonicalize(parseToken("-female:stockings"))).toBe('-f:"stockings"$');
    expect(canonicalize(parseToken('~language:"korean$"'))).toBe('~l:"korean"$');
  });

  it("leaves a wildcard and what has no namespace as typed", () => {
    expect(canonicalize(parseToken("f:big*"))).toBe("f:big*");
    expect(canonicalize(parseToken("-uploader:someone"))).toBe("-uploader:someone");
    expect(canonicalize(parseToken("stockings"))).toBe("stockings");
  });
});

describe("a query, read", () => {
  it("takes the first artist without a sign, and leaves the others to the rest", () => {
    const state = parseQuery("-a:first artist:second a:third");

    expect(state.artist).toEqual({ value: "second" });
    expect(state.rest).toEqual(['-a:"first"$', 'a:"third"$']);
  });

  it("sorts the tags by their kind, each once, with its first sign's mode", () => {
    const state = parseQuery(
      "f:stockings ~female:Stockings -o:artbook l:korean ~m:muscle comment:nice word",
    );

    expect([...state.content]).toEqual([
      ["f:stockings", { ns: "f", value: "stockings", mode: "+" }],
      ["m:muscle", { ns: "m", value: "muscle", mode: "~" }],
    ]);
    expect([...state.format]).toEqual([
      ["o:artbook", { ns: "o", value: "artbook", mode: "-" }],
    ]);
    expect([...state.language]).toEqual([
      ["l:korean", { ns: "l", value: "korean", mode: "+" }],
    ]);
    expect(state.rest).toEqual(["comment:nice", "word"]);
  });

  it("leaves a wildcard tag to the rest, as it was typed", () => {
    const state = parseQuery("f:big* l:kor%");

    expect(state.content.size).toBe(0);
    expect(state.language.size).toBe(0);
    expect(state.rest).toEqual(["f:big*", "l:kor%"]);
  });

  it("counts the content tags, formats and languages, not the artist", () => {
    expect(
      scoredKeys(parseQuery("a:someone f:stockings o:artbook -l:korean word")),
    ).toEqual(["f:stockings", "o:artbook", "l:korean"]);
  });
});

describe("a query, built", () => {
  it("is in the script's order: artist, content, formats, languages, rest; each +, ~, −", () => {
    const query =
      'word -l:rewrite ~o:"full color" f:stockings -m:muscle ~x:"group" o:artbook l:korean artist:"someone"$ uploader:me';

    expect(buildQuery(parseQuery(query))).toBe(
      [
        'a:"someone"$',
        'f:"stockings"$',
        '~x:"group"$',
        '-m:"muscle"$',
        'o:"artbook"$',
        '~o:"full color"$',
        'l:"korean"$',
        '-l:"rewrite"$',
        "word",
        "uploader:me",
      ].join(" "),
    );
  });

  it("is the same when built again", () => {
    const once = buildQuery(parseQuery("female:stockings -lang:korean a:x"));

    expect(buildQuery(parseQuery(once))).toBe(once);
  });

  it("is empty for an empty query", () => {
    expect(buildQuery(parseQuery("   "))).toBe("");
  });
});

describe("what the builder counts", () => {
  it("is the characters, and the tags included or optional and excluded", () => {
    expect(
      countQuery('a:"x"$ f:"a"$ ~f:"b"$ -l:"c"$ -o:"d"$ word -uploader:me'),
    ).toEqual({
      characters: 55,
      inclusions: 3,
      exclusions: 2,
    });
  });
});

it("has each content namespace in exactly one column", () => {
  const columned = CONTENT_COLUMNS.flatMap((column) => column.namespaces);

  expect(columned.toSorted()).toEqual([...CONTENT_NAMESPACES].toSorted());
});

it("tells tags apart whatever their case", () => {
  expect(tagKey("f", "Big Breasts")).toBe("f:big breasts");
});
