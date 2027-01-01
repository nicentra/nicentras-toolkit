// What a turn of the wheel is, while the preview is open: a step from image
// to image, or nothing. One notch of a mouse's wheel is a step, and one push
// on a touchpad is a step, whose events go on for a second as it slows down.
// A rule on the events alone, without a clock of its own.
//
// Firefox says which it is by the unit of an event's size (`deltaMode`, where
// a page reads it before the size): a wheel turns by lines, 3 to a notch, and
// a fine one by parts of a line; a touchpad pushes by pixels.

/** An event of the wheel, as the rule reads it. */
export type Turned = {
  /** When, in ms (`timeStamp`). */
  at: number;
  /** How far down, or up where it is below 0. */
  by: number;
  /** In lines or pages (a wheel), or in pixels (a touchpad). */
  lines: boolean;
};

export type Wheel = {
  /** When the last event was. */
  at: number;
  /**
   * Whether the wheel was turning already as the preview opened, as the owner
   * scrolled the page: it does nothing until it has rested.
   */
  held: boolean;
  /** Which way the push goes: 0 before the first. */
  way: -1 | 0 | 1;
  /** How far it has gone since it began, or since its last step. */
  moved: number;
  /** Whether it has made its step. */
  stepped: boolean;
  /** How far it went the other way meanwhile: a finger is never quite still. */
  back: number;
  /** A touchpad's push: how fast it goes, how fast it was at most, and at least since it slowed down. */
  speed: number;
  peak: number;
  low: number;
};

/** How long the wheel rests between two pushes, in ms. */
const REST = 180;
/** How long a wheel that was turning as the preview opened has to rest, in ms. */
export const HELD_REST = 400;
/** How far a push on a touchpad goes before it is one, in px: a finger laid down moves a little. */
const LEAST = 20;
/** How many lines a notch of a wheel is. */
const NOTCH = 3;

const begun = (at: number, way: -1 | 0 | 1): Wheel => ({
  at,
  held: false,
  way,
  moved: 0,
  stepped: false,
  back: 0,
  speed: 0,
  peak: 0,
  low: Number.POSITIVE_INFINITY,
});

/** The wheel as the preview opens at `now`, which was last turned at `last`. */
export const wheelAt = (now: number, last: number): Wheel => ({
  ...begun(last, 0),
  held: now - last < HELD_REST,
});

/** What an event of the wheel makes of it, and the step it is: 1 to the next image, −1 to the previous one. */
export function turn(wheel: Wheel, { at, by, lines }: Turned): [Wheel, -1 | 0 | 1] {
  if (!by) return [wheel, 0];
  const rested = at - wheel.at;
  if (wheel.held && rested < HELD_REST) return [{ ...wheel, at }, 0];
  const way = by > 0 ? 1 : -1;
  const size = Math.abs(by);

  // A whole notch, or several at once, is a step.
  if (lines && size >= 1) return [{ ...begun(at, way), stepped: true }, way];

  let push = wheel.held || rested >= REST || !wheel.way ? begun(at, way) : wheel;
  if (push.way !== way) {
    // The other way: a push of its own once it is more than a finger's shake.
    const back = push.back + size;
    if (back < (lines ? 1 : LEAST)) return [{ ...push, at, back }, 0];
    push = { ...begun(at, way), moved: back - size };
  }
  push = { ...push, at, back: 0, moved: push.moved + size };

  if (lines) {
    // A fine wheel: a step as a notch begins, and one for each notch more.
    const far = push.stepped ? NOTCH : 1;
    if (push.moved < far) return [push, 0];
    return [{ ...push, moved: push.moved - far, stepped: true }, way];
  }

  push.speed = push.speed ? (push.speed + size) / 2 : size;
  if (push.stepped) {
    push.peak = Math.max(push.peak, push.speed);
    // It slows down: faster again is the next push, without a rest between.
    if (push.speed < push.peak * 0.6) push.low = Math.min(push.low, push.speed);
    if (push.speed <= push.low * 2 + 8) return [push, 0];
    push = { ...begun(at, way), moved: size, speed: size };
  }
  push.peak = Math.max(push.peak, push.speed);
  if (push.moved < LEAST) return [push, 0];
  return [{ ...push, stepped: true }, way];
}
