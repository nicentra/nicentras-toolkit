import { describe, expect, it } from "vitest";
import { HELD_REST, turn, type Turned, type Wheel, wheelAt } from "./wheel";

/** The steps that events make, each `[ms since the last, how far]`. */
function stepsOf(
  events: readonly (readonly [number, number])[],
  { lines = false, from = wheelAt(10_000, 0) }: { lines?: boolean; from?: Wheel } = {},
): number[] {
  let wheel = from;
  let at = 10_000;
  const steps: number[] = [];
  for (const [after, by] of events) {
    at += after;
    const [next, step] = turn(wheel, { at, by, lines } satisfies Turned);
    wheel = next;
    if (step) steps.push(step);
  }
  return steps;
}

/** A push on a touchpad: the finger speeds up, then the touchpad slows it down for most of a second. */
function push(way: 1 | -1, peak = 60): [number, number][] {
  const up = [0.1, 0.3, 0.6, 1].map((part) => part * peak);
  const down = Array.from({ length: 45 }, (_, at) => peak * 0.92 ** at);
  return [...up, ...down].map((size) => [16, way * Math.max(1, Math.round(size))]);
}

describe("a mouse's wheel", () => {
  it("is a step for each notch, however fast they come", () => {
    const notches: [number, number][] = [
      [0, 3],
      [30, 3],
      [25, 3],
      [400, -3],
      [20, 3],
    ];
    expect(stepsOf(notches, { lines: true })).toEqual([1, 1, 1, -1, 1]);
  });

  it("is one step where Firefox says a notch in pixels, as a driver's wheel does", () => {
    expect(
      stepsOf([
        [0, 120],
        [600, 120],
        [600, -120],
      ]),
    ).toEqual([1, 1, -1]);
  });

  it("is a step for a notch's worth of a fine wheel's parts", () => {
    // Two notches of 3 lines, each in 8 parts.
    const parts = Array.from({ length: 16 }, (): [number, number] => [12, 0.375]);
    expect(stepsOf(parts, { lines: true })).toEqual([1, 1]);
    // Part of a line is a touch of the wheel, no notch.
    expect(stepsOf([[0, 0.375]], { lines: true })).toEqual([]);
  });
});

describe("a touchpad", () => {
  it("makes one step of a push, its slowing tail included", () => {
    for (const peak of [20, 60, 200])
      for (const way of [1, -1] as const)
        expect(stepsOf(push(way, peak)), `${way} at ${peak}`).toEqual([way]);
  });

  it("makes one step of a finger that goes on and on", () => {
    expect(
      stepsOf(Array.from({ length: 120 }, (_, at) => [16, 24 + (at % 5)])),
    ).toEqual([1]);
  });

  it("makes a step of the next push, after a rest or into the tail of the one before", () => {
    const [first, second] = [push(1), push(1)];
    const pause = second.map(([after, by], at): [number, number] => [
      at ? after : 300,
      by,
    ]);
    expect(stepsOf([...first, ...pause])).toEqual([1, 1]);
    expect(stepsOf([...first.slice(0, 24), ...second])).toEqual([1, 1]);
    expect(stepsOf([...first.slice(0, 24), ...push(-1)])).toEqual([1, -1]);
  });

  it("makes nothing of a finger that is laid down, or of a shake the other way", () => {
    expect(
      stepsOf([
        [0, 2],
        [16, 3],
        [16, 1],
      ]),
    ).toEqual([]);
    const shaken = push(1);
    shaken.splice(20, 0, [16, -2], [16, -1]);
    expect(stepsOf(shaken)).toEqual([1]);
  });
});

describe("a wheel that turned as the preview opened", () => {
  it("does nothing until it has rested", () => {
    // The page was scrolled 50 ms before.
    const from = wheelAt(10_000, 9_950);
    const notch = [50, 3] as const;

    expect(stepsOf([notch, notch, notch], { lines: true, from })).toEqual([]);
    expect(stepsOf(push(1), { from })).toEqual([]);
    expect(
      stepsOf([notch, notch, [HELD_REST, 3], notch], { lines: true, from }),
    ).toEqual([1, 1]);
  });

  it("counts at once where the page's last turn is long ago", () => {
    expect(stepsOf([[0, 3]], { lines: true, from: wheelAt(10_000, 9_000) })).toEqual([
      1,
    ]);
  });
});
