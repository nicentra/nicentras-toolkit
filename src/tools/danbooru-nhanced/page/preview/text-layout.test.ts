import { describe, expect, it } from "vitest";
import {
  placeOf,
  type Rect,
  type Shape,
  spotOf,
  wordsAt,
  wordsBeside,
} from "./text-layout";

const STAGE = { width: 1280, height: 850 };
const PADDED = { ...STAGE, padding: { top: 20, right: 72, bottom: 20, left: 72 } };

const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

describe("a note's place on the picture shown", () => {
  const picture = { x: 300, y: 20, width: 600, height: 800 };
  const original = { width: 1200, height: 1600 };

  it("is scaled from the original to the picture as it is shown", () => {
    expect(
      placeOf({ x: 120, y: 200, width: 240, height: 100 }, original, picture),
    ).toEqual({ x: 360, y: 120, width: 120, height: 50 });
  });

  it("ends where the picture does", () => {
    expect(
      placeOf({ x: -100, y: 1500, width: 300, height: 400 }, original, picture),
    ).toEqual({ x: 300, y: 770, width: 100, height: 50 });
  });
});

describe("the words beside their places", () => {
  const words = [{ width: 200, height: 40 }];

  it("stand below their place, at its left edge, where nothing is in the way", () => {
    expect(
      wordsBeside([{ x: 400, y: 100, width: 100, height: 80 }], [words], STAGE, []),
    ).toEqual([{ x: 400, y: 186, width: 200, height: 40 }]);
  });

  it("cover no place, no other's words, nothing that is taken, and stay in the stage", () => {
    const places = [
      { x: 400, y: 100, width: 100, height: 80 },
      { x: 420, y: 190, width: 100, height: 80 },
      { x: 560, y: 120, width: 100, height: 80 },
      { x: 20, y: 780, width: 60, height: 60 },
    ];
    const taken = [{ x: 240, y: 700, width: 300, height: 140 }];
    const beside = wordsBeside(
      places,
      places.map(() => words),
      STAGE,
      taken,
    ) as Rect[];
    expect(beside).toHaveLength(4);
    beside.forEach((rect, at) => {
      for (const other of [...places, ...taken, ...beside.filter((_, i) => i !== at)])
        expect(overlap(rect, other)).toBe(false);
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.y + rect.height).toBeLessThanOrEqual(STAGE.height);
    });
  });

  it("are written narrower where that is what fits", () => {
    // A gap of 140 between two places that are nearly as high as the stage.
    const places = [
      { x: 0, y: 20, width: 500, height: 810 },
      { x: 640, y: 20, width: 640, height: 810 },
    ];
    const sizes = [
      [
        { width: 200, height: 40 },
        { width: 120, height: 80 },
      ],
      [{ width: 120, height: 40 }],
    ];
    expect(wordsBeside(places, sizes, STAGE, [])).toEqual([
      expect.objectContaining({ x: 506, width: 120 }),
      expect.objectContaining({ x: 514, width: 120 }),
    ]);
  });

  it("do not stand there at all where one of them does not fit", () => {
    const places = [
      { x: 400, y: 100, width: 100, height: 80 },
      { x: 0, y: 0, width: 1280, height: 850 },
    ];
    expect(wordsBeside(places, [words, words], STAGE, [])).toBeNull();
  });

  it("are given up in a moment where many leave each other no room", () => {
    const places = Array.from({ length: 60 }, (_, at) => ({
      x: 100 + (at % 10) * 105,
      y: 60 + Math.floor(at / 10) * 130,
      width: 60,
      height: 60,
    }));
    const began = performance.now();
    expect(
      wordsBeside(
        places,
        places.map(() => words),
        STAGE,
        [],
      ),
    ).toBeNull();
    expect(performance.now() - began).toBeLessThan(1000);
  });

  it("stand within the stage where the pointer asks for them alone", () => {
    const all = { x: 0, y: 0, width: 1280, height: 850 };
    expect(wordsAt(all, { width: 200, height: 40 }, STAGE)).toEqual({
      x: 8,
      y: 802,
      width: 200,
      height: 40,
    });
  });
});

describe("where the panel stands", () => {
  const both = (width: number, height: number): Shape[] => [
    { side: "right", width, height },
    { side: "below", width, height },
  ];
  const tall = { width: 1200, height: 1600 };
  const wide = { width: 1600, height: 900 };

  /** The picture as it is shown in what the spot leaves of the stage. */
  function picture(original: typeof tall, spot: ReturnType<typeof spotOf>): Rect {
    const width = 1136 - spot.right;
    const height = 810 - spot.bottom;
    const scale = Math.min(width / original.width, height / original.height, 1);
    const size = { width: original.width * scale, height: original.height * scale };
    return {
      x: 72 + (width - size.width) / 2,
      y: 20 + (height - size.height) / 2,
      ...size,
    };
  }

  it("is beside a tall picture, and below a wide one that leaves room there", () => {
    const beside = spotOf(tall, PADDED, both(330, 300));
    expect(beside.side).toBe("right");
    // As large as without the panel.
    expect(picture(tall, beside).height).toBe(810);
    const below = spotOf(wide, PADDED, both(330, 70));
    expect(below.side).toBe("below");
    expect(picture(wide, below).width).toBe(1136);
  });

  it("never covers the picture", () => {
    for (const original of [tall, wide, { width: 300, height: 200 }])
      for (const height of [60, 300, 700, 3000])
        for (const width of [330, 560, 820]) {
          const spot = spotOf(original, PADDED, both(width, height));
          expect(overlap(spot.panel, picture(original, spot))).toBe(false);
          expect(spot.panel.y).toBeGreaterThanOrEqual(0);
        }
  });

  it("takes the shape in which all is read at once, over a larger picture beside one that is scrolled", () => {
    const shapes = [...both(330, 1100), ...both(560, 620)];
    const spot = spotOf(wide, PADDED, shapes);
    expect(spot.panel).toMatchObject({ width: 560, height: 620 });
  });

  it("is scrolled where the picture would be too small for it else", () => {
    const shapes = [...both(330, 3000), ...both(820, 820)];
    const spot = spotOf(wide, PADDED, shapes);
    expect(spot.panel.width).toBe(330);
    expect(spot.panel.height).toBeLessThanOrEqual(834);
  });
});
