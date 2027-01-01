import { describe, expect, test } from "vitest";
import { ALIKE, begins, likeness, numbersIn, readName, readTitle } from "./titles";

/** What a title is read as: its one form, its season, its year. */
const as = (text: string, episode?: number) => {
  const { base, season, year } = readTitle(text, episode);
  return [base, season, year];
};

describe("a title in the one form", () => {
  test.each([
    ["Neko to Denchi"],
    ["neko-to-denchi"],
    ["NEKO, to: Denchi!"],
    ["Nekoto Denchi"],
    ["Ｎｅｋｏ　ｔｏ　Ｄｅｎｃｈｉ"],
    ["Neko to Denchi The Animation"],
    ["Neko to Denchi OVA"],
    ["OVA Neko to Denchi"],
    ["Néko tô Denchi"],
  ])("is the same however it is written: %s", (title) => {
    expect(as(title)).toEqual(["nekotodenchi", null, null]);
  });

  test("has long vowels as short ones, and `wo` as `o`, as a word of its own", () => {
    expect(as("Yuukidaruma Koujou wo Mamoru")).toEqual(as("Yukidaruma Kojo o Mamoru"));
    expect(as("Yūkidaruma Kōjō o Mamoru")).toEqual(as("Yukidaruma Koojoo wo Mamoru"));
    expect(as("Kawori")).not.toEqual(as("Kaori"));
  });

  test("keeps what makes another letter in Japanese", () => {
    expect(as("ガギグ")).not.toEqual(as("カキク"));
    expect(as("ｶﾞｷﾞｸﾞ")).toEqual(as("ガギグ"));
  });

  test("is not left without a word by what is left out of it", () => {
    expect(as("OVA")).toEqual(["ova", null, null]);
    expect(as("The Animation")).toEqual(["theanimation", null, null]);
  });

  test.each([
    ["neko-to-denchi-s2"],
    ["Neko to Denchi S02"],
    ["Neko to Denchi 2"],
    ["Neko to Denchi! 2"],
    ["Neko to Denchi II"],
    ["Neko to Denchi Season 2"],
    ["Neko to Denchi 2nd Season"],
    ["Neko to Denchi Second Season"],
    ["neko-to-denchi-2-the-animation"],
    ["neko-to-denchi-ii-the-animation"],
    ["Neko to Denchi OVA 2"],
    ["Neko to Denchi OVA2"],
    ["Neko to Denchi2"],
  ])("has its season beside it: %s", (title) => {
    expect(as(title)).toEqual(["nekotodenchi", 2, null]);
  });

  test.each([
    ["猫と電池2"],
    ["猫と電池 ２"],
    ["猫と電池 第2期"],
    ["猫と電池 第二期"],
    ["猫と電池 2期"],
    ["猫と電池 THE ANIMATION 2"],
    ["OVA猫と電池 2"],
    ["猫と電池2THE ANIMATION"],
    ["猫と電池2 第1話"],
    ["猫と電池2 ＃1話"],
  ])("has the season of a Japanese one beside it: %s", (title) => {
    expect(as(title)).toEqual(["猫と電池", 2, null]);
  });

  test("says no season where it says the first", () => {
    for (const title of [
      "Neko to Denchi 1",
      "Neko to Denchi Season 1",
      "猫と電池 第1期",
    ])
      expect(readTitle(title).season).toBeNull();
  });

  test("has its year beside it, and is no season of it", () => {
    expect(as("neko-to-denchi-2018")).toEqual(["nekotodenchi", null, 2018]);
    expect(as("Neko to Denchi (2018)")).toEqual(["nekotodenchi", null, 2018]);
    expect(as("Neko to Denchi 2 (2018)")).toEqual(["nekotodenchi", 2, 2018]);
    // Too high for a season, and no year.
    expect(as("Neko to Denchi 99")).toEqual(["nekotodenchi99", null, null]);
  });

  test("is without the episode that the page is of", () => {
    expect(as("Neko to Denchi! 2 - 1", 1)).toEqual(["nekotodenchi", 2, null]);
    expect(as("Neko to Denchi 2", 2)).toEqual(["nekotodenchi", null, null]);
    expect(as("Neko to Denchi 2 Episode 1", 1)).toEqual(["nekotodenchi", 2, null]);
    // Another number is the title's own.
    expect(as("Neko to Denchi 2", 1)).toEqual(["nekotodenchi", 2, null]);
  });
});

describe("a name in an address", () => {
  /** The ways a name is read: its series', its season, its episode. */
  const read = (name: string, seasonToo = true) =>
    readName(name, { seasonToo }).map((way) => [
      way.name,
      way.title.season,
      way.episode,
    ]);

  test("ends in its episode, which is no part of the series' name", () => {
    expect(read("neko-to-denchi-1")).toEqual([["neko-to-denchi", null, 1]]);
    expect(read("neko-to-denchi-the-animation-1")).toEqual([
      ["neko-to-denchi-the-animation", null, 1],
    ]);
    expect(read("neko-to-denchi-ova-1")).toEqual([["neko-to-denchi-ova", null, 1]]);
    expect(read("neko-to-denchi-ep-1")).toEqual([["neko-to-denchi", null, 1]]);
    expect(read("neko-to-denchi")).toEqual([["neko-to-denchi", null, null]]);
    expect(read("neko-to-denchi-special")).toEqual([
      ["neko-to-denchi-special", null, null],
    ]);
  });

  test("has its season before its episode", () => {
    expect(read("neko-to-denchi-2-ep-1")).toEqual([["neko-to-denchi-2", 2, 1]]);
    expect(read("neko-to-denchi-2-episode-1")).toEqual([["neko-to-denchi-2", 2, 1]]);
    expect(read("neko-to-denchi-s2-1")).toEqual([["neko-to-denchi-s2", 2, 1]]);
    expect(read("neko-to-denchi-2018-ep-1")).toEqual([
      ["neko-to-denchi-2018", null, 1],
    ]);
    expect(readName("neko-to-denchi-2018-1", { seasonToo: true })[0]?.title.year).toBe(
      2018,
    );
  });

  test("is no episode where the number is the season's or a year", () => {
    expect(read("neko-to-denchi-season-2")).toEqual([
      ["neko-to-denchi-season-2", 2, null],
    ]);
    expect(read("neko-to-denchi-2018")).toEqual([["neko-to-denchi-2018", null, null]]);
  });

  test("can end in an episode or a season where the site writes them alike", () => {
    expect(read("neko-to-denchi-2")).toEqual([
      ["neko-to-denchi", null, 2],
      ["neko-to-denchi-2", 2, null],
    ]);
    expect(read("neko-to-denchi-2", false)).toEqual([["neko-to-denchi", null, 2]]);
  });
});

describe("two titles beside each other", () => {
  const how = (one: string, other: string) =>
    likeness(readTitle(one), readTitle(other));

  test("are alike by how little has to be changed", () => {
    expect(how("Mite Kudasai Densha", "Mite Kudasaii Densha")).toBeGreaterThan(0.9);
    expect(how("Neko to Denchi", "Neko to Denki")).toBeGreaterThan(0.8);
    expect(how("Neko to Denchi", "Sakana Densha")).toBeLessThan(ALIKE);
    expect(how("!!!", "???")).toBe(0);
  });

  test("have the same numbers, or not, wherever those stand", () => {
    expect(numbersIn(readTitle("Neko II: Denchi no Machi 3"))).toBe("2");
    expect(numbersIn(readTitle("Neko: Denchi no Machi"))).toBe("");
  });

  test("can begin alike, by whole words", () => {
    const begun = (one: string, other: string) =>
      begins(readTitle(one), readTitle(other));
    expect(begun("Neko to Denchi", "Neko to Denchi: Umi no Machi")).toBe(true);
    expect(begun("Neko to Denchi Special", "Neko to Denchi")).toBe(true);
    expect(begun("Neko to Denchi", "Neko to Denchiya")).toBe(false);
    // Many a title begins with a cat.
    expect(begun("Neko", "Neko to Denchi")).toBe(false);
    expect(begun("Neko to Denchi", "Neko to Denchi")).toBe(false);
  });
});
