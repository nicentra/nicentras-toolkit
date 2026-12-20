import { describe, expect, it } from "vitest";
import { isListed, keyed, movedAmong } from "./arranged";
import { DEFAULTS, type ToolbarItem } from "./settings";

const ids = (items: readonly ToolbarItem[]) => items.map((item) => item.id).join(" ");
const listed = (item: ToolbarItem) => isListed(item.id);
const BAR = DEFAULTS.toolbarItems;

describe("moving one of the bar's controls the options page lists", () => {
  it("does not list the preview's toggles, which the preview brings", () => {
    expect(BAR.filter(listed).map((item) => item.id)).toEqual([
      "order",
      "rating",
      "date",
      "favorites",
      "spacer",
      "saved",
    ]);
  });

  it("takes along the controls it does not list that follow the one moved", () => {
    // The spacer, fifth of those listed, to the end.
    expect(ids(movedAmong(BAR, listed, 4, 5))).toBe(
      "order rating date favorites saved spacer preview sound",
    );
    // The saved searches, last, to the top.
    expect(ids(movedAmong(BAR, listed, 5, 0))).toBe(
      "saved order rating date favorites spacer preview sound",
    );
  });

  it("keeps first a control it does not list that is before every one it lists", () => {
    const items: ToolbarItem[] = [
      { id: "sound", visible: false },
      { id: "order", visible: true },
      { id: "date", visible: true },
    ];
    expect(movedAmong(items, listed, 1, 0)).toEqual([
      { id: "sound", visible: false },
      { id: "date", visible: true },
      { id: "order", visible: true },
    ]);
  });

  it("moves nothing for a place that is not there, and stops at the ends", () => {
    expect(movedAmong(BAR, listed, 9, 0)).toEqual(BAR);
    expect(ids(movedAmong(BAR, listed, 0, 99))).toBe(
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
