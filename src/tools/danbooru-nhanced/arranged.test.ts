import { describe, expect, it } from "vitest";
import { keyed, movedAmong } from "./arranged";
import { DEFAULTS, type ToolbarItem } from "./settings";

const ids = (items: readonly ToolbarItem[]) => items.map((item) => item.id).join(" ");
const every = () => true;
const BAR = DEFAULTS.toolbarItems;

describe("moving one of the bar's controls", () => {
  it("puts it at its new place, the others keeping their order", () => {
    // The spacer, fifth, to the end.
    expect(ids(movedAmong(BAR, every, 4, 7))).toBe(
      "order rating date favorites preview sound saved spacer",
    );
    // The sound toggle, seventh, to the top.
    expect(ids(movedAmong(BAR, every, 6, 0))).toBe(
      "sound order rating date favorites spacer preview saved",
    );
  });

  it("moves nothing for a place that is not there, and stops at the ends", () => {
    expect(movedAmong(BAR, every, 9, 0)).toEqual(BAR);
    expect(ids(movedAmong(BAR, every, 0, 99))).toBe(
      "rating date favorites spacer preview sound saved order",
    );
  });
});

describe("the keys of the saved searches' rows", () => {
  const A = { name: "A", query: "a" };
  const B = { name: "B", query: "b" };

  it("stay where the list comes back as it was written", () => {
    const rows = keyed([], [A, B]);

    expect(keyed(rows, [{ ...A }, { ...B }]).map((row) => row.key)).toEqual(
      rows.map((row) => row.key),
    );
  });

  it("go with a search that moved elsewhere", () => {
    const rows = keyed([], [A, B]);

    expect(keyed(rows, [B, A]).map((row) => row.key)).toEqual(
      rows.map((row) => row.key).reverse(),
    );
  });

  it("are new for a search changed elsewhere, and for two the same each its own", () => {
    const rows = keyed([], [A, A]);
    const [first, second] = rows;

    const again = keyed(rows, [A, { name: "A", query: "changed" }, A]);

    expect(again[0]?.key).toBe(first?.key);
    expect(again[2]?.key).toBe(second?.key);
    expect(again[1]?.key).not.toBe(first?.key);
    expect(again[1]?.key).not.toBe(second?.key);
  });
});
