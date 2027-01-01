import { describe, expect, it } from "vitest";
import { planAround, planResting } from "./plan";
import type { Artwork, Picture, Ugoira } from "./work";

const picture = (name: string) => ({ regular: name }) as Picture;
/** A work with `count` images, the page's `p0` among them, or a ugoira. */
const work = (id: string, count = 1, ugoira = false) =>
  ({ id, count, ugoira, first: picture(`${id}-1`) }) as Artwork;

/** A list of twenty works, `0` to `19`; known are `works`, and the images or the frames of `whole`. */
function list(works: Artwork[], whole: string[] = []) {
  const known = new Map(works.map((each) => [each.id, each]));
  const none = () => Promise.resolve(null);
  const store = {
    get: (id: string) => known.get(id),
    load: none,
    pictures: (id: string) => {
      const { count = 0 } = known.get(id) ?? {};
      return count === 1 || whole.includes(id)
        ? Array.from({ length: count }, (_, at) => picture(`${id}-${at + 1}`))
        : undefined;
    },
    loadPictures: none,
    ugoira: (id: string) => (whole.includes(id) ? ({} as Ugoira) : undefined),
    loadUgoira: none,
  };
  const near = (place: number) =>
    place >= 0 && place < 20 ? { id: String(place), guess: `${place}-guess` } : null;
  return {
    store,
    around: (index: number, { at = 0, step = 1 as 1 | -1, range = 5 } = {}) => {
      const plan = planAround(store, {
        near,
        index,
        at,
        step,
        range,
        zipOf: ({ id }) => `${id}.zip`,
      });
      return {
        questions: plan.questions.map(({ key }) => key),
        files: plan.files.map(({ address }) => address),
      };
    },
  };
}

describe("what is loaded around the work shown", () => {
  it("is the works the way the owner goes, and two the other way, the nearest first", () => {
    const { around } = list([work("10")]);
    expect(around(10)).toEqual({
      questions: ["11", "9", "12", "8", "13", "14", "15"].map((id) => `work ${id}`),
      files: ["11", "9", "12", "8", "13", "14", "15"].map((id) => `${id}-guess`),
    });
    expect(around(10, { step: -1, range: 3 }).questions).toEqual(
      ["9", "11", "8", "12", "7"].map((id) => `work ${id}`),
    );
    expect(around(10, { range: 1 }).questions).toEqual(["work 11", "work 9"]);
    expect(list([work("19")]).around(19, { range: 1 }).questions).toEqual(["work 18"]);
  });

  it("is none of them where that is turned off, and its own images all the same", () => {
    const { around } = list([work("10", 9)], ["10"]);
    expect(around(10, { at: 2, range: 0 })).toEqual({
      questions: [],
      files: ["10-4", "10-2", "10-5", "10-6", "10-7", "10-8"],
    });
  });

  it("is its next image before the next work, and the one before it before the work behind", () => {
    const { around } = list([work("10", 9)], ["10"]);
    expect(around(10, { at: 2, range: 1 }).files.slice(0, 5)).toEqual([
      "10-4",
      "11-guess",
      "10-2",
      "9-guess",
      "10-5",
    ]);
  });

  it("is the address pixiv names, and no guess, once the work is known", () => {
    const { around } = list([work("10"), work("11"), work("9")]);
    expect(around(10, { range: 1 })).toEqual({ questions: [], files: ["11-1", "9-1"] });
  });

  it("is the next work's second and third image, as ↓ runs on into it, and no other's", () => {
    const works = [work("10"), work("11", 7), work("12", 7), work("9", 7)];
    expect(list(works).around(10, { range: 2 }).questions).toEqual([
      "images 11",
      "work 8",
    ]);
    const { around } = list(works, ["9", "11", "12"]);
    expect(around(10, { range: 1 }).files).toEqual(["11-1", "9-1", "11-2", "11-3"]);
    expect(around(10, { range: 1, step: -1 }).files).toEqual(["9-1", "11-1"]);
  });

  it("is the next work's zip where it is a ugoira", () => {
    const works = [work("10"), work("11", 1, true), work("9")];
    expect(list(works).around(10, { range: 1 }).questions).toEqual(["frames 11"]);
    expect(list(works, ["11"]).around(10, { range: 1 }).files).toEqual([
      "11-1",
      "9-1",
      "11.zip",
    ]);
  });

  it("begins with its own first picture while pixiv has not said the work", () => {
    expect(list([]).around(10, { range: 1 })).toEqual({
      questions: ["work 11", "work 9"],
      files: ["10-guess", "11-guess", "9-guess"],
    });
  });
});

it("loads the work the pointer rests on, then its images, and its first picture from the start", () => {
  const near = { id: "3", guess: "3-guess" };
  const said = (works: Artwork[], whole?: string[]) => {
    const { questions, files } = planResting(list(works, whole).store, near);
    return [questions.map(({ key }) => key), files.map(({ address }) => address)];
  };
  expect(said([])).toEqual([["work 3"], ["3-guess"]]);
  expect(said([work("3", 4)])).toEqual([["images 3"], ["3-1"]]);
  expect(said([work("3", 4)], ["3"])).toEqual([[], ["3-1"]]);
  expect(said([work("3")])).toEqual([[], ["3-1"]]);
});
