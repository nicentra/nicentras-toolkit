import { describe, expect, it } from "vitest";
import {
  type Box,
  landingAt,
  moved,
  readArrangement,
  withHidden,
} from "@/ui/arrangement";

/** An arrangement written short: an id, and a dash before it where it is hidden. */
const written = (...items: string[]) =>
  items.map((item) => ({ id: item.replace(/^-/, ""), hidden: item.startsWith("-") }));
const short = (list: { id: string; hidden: boolean }[]) =>
  list.map(({ id, hidden }) => (hidden ? `-${id}` : id));

const KNOWN = ["a", "b", "c", "d"] as const;

describe("what was kept, read back against the ids the page knows", () => {
  it.each([
    ["nothing kept is the default order, every one shown", null, "a b c d"],
    ["what is no list is the default", { a: true }, "a b c d"],
    ["a text is no list either", "a,b,c,d", "a b c d"],
    ["an empty list is the default", [], "a b c d"],
    ["the order and what is hidden are kept", written("d", "-b", "a", "c"), "d -b a c"],
    [
      "an id the page does not know any more is passed over",
      written("c", "gone", "b", "a", "d"),
      "c b a d",
    ],
    [
      "an id the list lacks follows the id it follows by default",
      written("d", "a", "c"),
      "d a b c",
    ],
    ["one that is first by default comes first", written("c", "b", "d"), "a c b d"],
    [
      "two the list lacks follow each other where the default puts them",
      written("d", "a"),
      "d a b c",
    ],
    [
      "one the list lacks is shown, whatever is hidden beside it",
      written("-a", "c", "d"),
      "-a b c d",
    ],
    ["an id twice counts the first time", written("b", "-b", "a", "c", "d"), "b a c d"],
    [
      "an entry without an id is passed over, and one only true is hidden",
      [
        { id: "b", hidden: "yes" },
        { hidden: true },
        7,
        null,
        { id: "a", hidden: true },
      ],
      "b c d -a",
    ],
  ])("%s", (_, kept, read) => {
    expect(short(readArrangement(kept, KNOWN)).join(" ")).toBe(read);
  });
});

describe("changing an arrangement", () => {
  it("moves an item to another place among them all", () => {
    const list = written("a", "-b", "c", "d");
    expect(short(moved(list, "a", 2))).toEqual(["-b", "c", "a", "d"]);
    expect(short(moved(list, "d", 0))).toEqual(["d", "a", "-b", "c"]);
    // A place past either end is the end.
    expect(short(moved(list, "c", 9))).toEqual(["a", "-b", "d", "c"]);
    expect(short(moved(list, "c", -3))).toEqual(["c", "a", "-b", "d"]);
  });

  it("hides and shows an item where it is", () => {
    const list = written("a", "b");
    expect(short(withHidden(list, "b", true))).toEqual(["a", "-b"]);
    expect(short(withHidden(withHidden(list, "b", true), "b", false))).toEqual([
      "a",
      "b",
    ]);
  });
});

/** A box `left top width height`. */
const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

/** The sidebar: a column of entries 28 high, 4 apart. */
const COLUMN = [0, 1, 2, 3, 4].map((at) => box(0, at * 32, 200, 28));

/** The Dashboard's cards in two columns of 300, 16 apart, rows 200 high. */
const TWO = [0, 1, 2, 3, 4].map((at) =>
  box((at % 2) * 316, Math.floor(at / 2) * 216, 300, 200),
);

/**
 * Three columns, the first card two wide, then two in a row, then one two
 * wide beside one: as the libraries and what was left part of the way are.
 */
const THREE = [
  box(0, 0, 616, 200),
  box(632, 0, 300, 200),
  box(0, 216, 300, 200),
  box(316, 216, 300, 200),
  box(632, 216, 300, 200),
  box(0, 432, 616, 200),
  box(632, 432, 300, 200),
];

describe("where an item that is let go of lands", () => {
  it.each([
    // In a column the upper half of an entry is before it, the lower after.
    ["a column: on the upper half of the first", COLUMN, 3, 5, 0],
    ["a column: on the lower half of the first", COLUMN, 3, 25, 1],
    ["a column: on the upper half of the one before it", COLUMN, 3, 70, 2],
    ["a column: on the lower half of the one before it, no move", COLUMN, 3, 90, 3],
    ["a column: on itself, no move", COLUMN, 3, 110, 3],
    ["a column: on the upper half of the one after it, no move", COLUMN, 3, 130, 3],
    ["a column: on the lower half of the last", COLUMN, 1, 150, 4],
    ["a column: below them all", COLUMN, 0, 900, 4],
    ["a column: above them all", COLUMN, 4, -50, 0],
    ["a column: in the room between the second and the third", COLUMN, 0, 61, 1],
    ["a column: nearer the third in that room", COLUMN, 0, 63, 1],
  ] as const)("%s", (_, boxes, from, y, place) => {
    expect(landingAt(boxes, from, { x: 100, y }).place).toBe(place);
  });

  it.each([
    // In a row the left half of a card is before it, the right half after.
    ["two columns: left half of the second card", TWO, 4, 400, 100, 1],
    ["two columns: right half of the second card", TWO, 4, 580, 100, 2],
    ["two columns: right half of the last card of a row", TWO, 0, 600, 300, 3],
    ["two columns: left half of a card, from before it", TWO, 0, 350, 300, 2],
    // The last card is alone in its row: its upper half is before it.
    ["two columns: upper half of a card alone in its row", TWO, 0, 100, 450, 3],
    ["two columns: lower half of a card alone in its row", TWO, 0, 100, 600, 4],
    ["two columns: beside the grid, at the height of a row", TWO, 0, 900, 300, 3],
    ["two columns: right after the card before it, no move", TWO, 4, 900, 300, 4],
    ["three columns: right half of a card two wide", THREE, 4, 500, 100, 1],
    ["three columns: left half of a card two wide", THREE, 4, 100, 100, 0],
    ["three columns: right half of the card beside it", THREE, 0, 900, 100, 1],
    ["three columns: left half of the first of a row", THREE, 6, 100, 300, 2],
    ["three columns: below them all, at the right", THREE, 0, 900, 900, 6],
  ] as const)("%s", (_, boxes, from, x, y, place) => {
    expect(landingAt(boxes, from, { x, y }).place).toBe(place);
  });

  it("says beside which box and on which side, for the line", () => {
    expect(landingAt(TWO, 4, { x: 580, y: 100 })).toEqual({
      place: 2,
      beside: 1,
      after: true,
      inRow: true,
    });
    expect(landingAt(COLUMN, 0, { x: 100, y: 140 })).toEqual({
      place: 3,
      beside: 4,
      after: false,
      inRow: false,
    });
  });
});
