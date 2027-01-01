// Where a picture's text goes in the preview (#111): its notes' places on the
// picture as it is shown, where the words of each stand beside its place, and
// where the panel stands that has the words which do not fit there. Rules
// alone, in pixels of the preview's stage; what is drawn is `text.ts`'s.

export type Size = { width: number; height: number };
export type Rect = Size & { x: number; y: number };

/** How far words stand from their place, and the panel from the picture. */
const GAP = 6;
/** How far words stay from the stage's edge. */
const EDGE = 8;

const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

/** Whether `a` lies within `stage`, a little from its edge. */
const within = (a: Rect, stage: Size) =>
  a.x >= EDGE &&
  a.y >= EDGE &&
  a.x + a.width <= stage.width - EDGE &&
  a.y + a.height <= stage.height - EDGE;

/**
 * The place of a note on the picture shown at `picture`, whose original is
 * `original`: a note's own numbers are of the original. What of it lies
 * beside the picture is left out.
 */
export function placeOf(note: Rect, original: Size, picture: Rect): Rect {
  const across = picture.width / original.width;
  const down = picture.height / original.height;
  const clamp = (value: number, most: number) => Math.min(Math.max(value, 0), most);
  const left = clamp(note.x * across, picture.width);
  const top = clamp(note.y * down, picture.height);
  return {
    x: picture.x + left,
    y: picture.y + top,
    width: clamp((note.x + note.width) * across, picture.width) - left,
    height: clamp((note.y + note.height) * down, picture.height) - top,
  };
}

/** Where words of a size may stand beside their place, the best first: below it, above it, at its sides. */
export function besides(place: Rect, words: Size): Rect[] {
  const centre = place.x + (place.width - words.width) / 2;
  const middle = place.y + (place.height - words.height) / 2;
  const right = place.x + place.width;
  const bottom = place.y + place.height;
  const across = [place.x, centre, right - words.width];
  const down = [place.y, middle, bottom - words.height];
  return [
    ...across.map((x) => ({ x, y: bottom + GAP })),
    ...across.map((x) => ({ x, y: place.y - GAP - words.height })),
    ...down.map((y) => ({ x: right + GAP, y })),
    ...down.map((y) => ({ x: place.x - GAP - words.width, y })),
  ].map((at) => ({ ...at, ...words }));
}

/** How many tries the words get to find places that leave each other room. */
const TRIES = 4000;

/**
 * Where the words of every note stand beside its place, or null where they
 * do not all fit: within the stage, over no place, over no other's words, and
 * over nothing of `taken` (the panel, the preview's buttons). `sizes` are
 * the sizes each note's words may be written in, the best first.
 */
export function wordsBeside(
  places: readonly Rect[],
  sizes: readonly (readonly Size[])[],
  stage: Size,
  taken: readonly Rect[],
): Rect[] | null {
  const free = places.map((place, at) =>
    (sizes[at] ?? [])
      .flatMap((size) => besides(place, size))
      .filter(
        (words) =>
          within(words, stage) &&
          ![...places, ...taken].some((other) => overlap(words, other)),
      ),
  );
  if (free.some((rects) => !rects.length)) return null;
  // Those with the fewest choices first, and back where one has none left.
  const order = free.map((_, at) => at);
  order.sort((a, b) => (free[a]?.length ?? 0) - (free[b]?.length ?? 0));
  const chosen: (Rect | undefined)[] = places.map(() => undefined);
  let tries = TRIES;
  const settle = (step: number): boolean => {
    const note = order[step];
    if (note === undefined) return true;
    for (const words of free[note] ?? []) {
      if ((tries -= 1) < 0) return false;
      if (chosen.some((other) => other && overlap(words, other))) continue;
      chosen[note] = words;
      if (settle(step + 1)) return true;
      chosen[note] = undefined;
    }
    return false;
  };
  return settle(0) ? (chosen as Rect[]) : null;
}

/** Where words pointed at stand: beside their place, over whatever is there, within the stage. */
export function wordsAt(place: Rect, words: Size, stage: Size): Rect {
  const there = besides(place, words).find((rect) => within(rect, stage));
  if (there) return there;
  const clamp = (value: number, size: number, most: number) =>
    Math.max(EDGE, Math.min(value, most - EDGE - size));
  return {
    x: clamp(place.x, words.width, stage.width),
    y: clamp(place.y + place.height + GAP, words.height, stage.height),
    ...words,
  };
}

/** The stage: its size, and its padding, within which the picture is. */
export type Stage = Size & {
  padding: { top: number; right: number; bottom: number; left: number };
};

/** A way the panel can stand: at the picture's right or below it, in a width, as high as its words need. */
export type Shape = Size & { side: "right" | "below" };

/** Where the panel stands, and the room it takes from the picture, on top of the stage's padding. */
export type Spot = {
  panel: Rect;
  side: Shape["side"];
  right: number;
  bottom: number;
};

/** What of the stage's height a panel below the picture takes at most. */
const BELOW = 0.45;
/** How much smaller a picture may be made so that all words are read without scrolling. */
const LEAST = 0.45;
/** Between the panel and the picture. */
const APART = 12;

/** How large a picture is shown in a room, never larger than itself. */
const scaleIn = (original: Size, width: number, height: number) =>
  Math.max(
    0,
    Math.min(
      Math.max(width, 0) / original.width,
      Math.max(height, 0) / original.height,
      1,
    ),
  );

/**
 * Where the panel stands so that it covers nothing of the picture and leaves
 * it as large as it can be, of the `shapes` it can have. A shape in which all
 * its words are read at once is chosen over one that has to be scrolled,
 * unless the picture would become too small for it.
 */
export function spotOf(original: Size, stage: Stage, shapes: readonly Shape[]): Spot {
  const { padding } = stage;
  const width = stage.width - padding.left - padding.right;
  const height = stage.height - padding.top - padding.bottom;
  const full = scaleIn(original, width, height);

  const ways = shapes.map((shape) => {
    const most =
      shape.side === "right" ? stage.height - 2 * EDGE : stage.height * BELOW;
    const high = Math.min(shape.height, most);
    const wide = Math.min(shape.width, width);
    const across = original.width * full;
    const down = original.height * full;
    // Where there is room beside the picture as it stands, it stays there.
    const right =
      shape.side === "right" && (width - across) / 2 < wide + APART ? wide + APART : 0;
    const under = high + EDGE + APART;
    const bottom =
      shape.side === "below" && (height - down) / 2 + padding.bottom < under
        ? Math.max(0, under - padding.bottom)
        : 0;
    return {
      shape,
      wide,
      high,
      right,
      bottom,
      whole: shape.height <= most,
      scale: scaleIn(original, width - right, height - bottom),
    };
  });
  const score = ({ whole, scale }: (typeof ways)[number]) =>
    (whole && scale >= full * LEAST ? 10 : 0) + scale / (full || 1);
  // The first of those as good as the best, to a hair: the order is of taste.
  const best = Math.max(...ways.map(score));
  const way = ways.find((one) => score(one) >= best - 0.02) as (typeof ways)[number];
  return {
    side: way.shape.side,
    right: way.right,
    bottom: way.bottom,
    panel: {
      x:
        way.shape.side === "right"
          ? stage.width - padding.right - way.wide
          : padding.left + (width - way.wide) / 2,
      y: stage.height - EDGE - way.high,
      width: way.wide,
      height: way.high,
    },
  };
}
