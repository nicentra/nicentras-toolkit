import { describe, expect, it } from "vitest";
import {
  illustAnswer,
  pagesAnswer,
  PIXIV_FEED,
  type PixivWork,
  ugoiraAnswer,
} from "../../../../test/pixiv-works";
import { around, artworkOf, picturesOf, ugoiraOf, wantsOriginal, zipOf } from "./work";

const [LANDSCAPE, SET, UGOIRA, TOWER] = PIXIV_FEED[0] as [
  PixivWork,
  PixivWork,
  PixivWork,
  PixivWork,
];

describe("a work", () => {
  it("is read from pixiv's answer", () => {
    expect(
      artworkOf(
        illustAnswer(LANDSCAPE, { id: "5000", private: false }, { english: true }),
      ),
    ).toMatchObject({
      id: "9101",
      title: LANDSCAPE.title,
      userId: LANDSCAPE.userId,
      userName: LANDSCAPE.userName,
      ugoira: false,
      restrict: 0,
      ai: false,
      count: 1,
      bookmarked: true,
      bookmarks: 5359,
      tags: [
        { name: "風景", translation: "scenery" },
        { name: "山", translation: "mountain" },
        { name: "朝", translation: null },
      ],
      first: { width: 1600, height: 1000 },
    });
    expect(artworkOf(illustAnswer(TOWER, null))).toMatchObject({
      restrict: 1,
      ai: true,
      bookmarked: false,
    });
    expect(artworkOf(illustAnswer(UGOIRA, null))?.ugoira).toBe(true);
  });

  it("has no translation of a tag that says the tag again", () => {
    const tags = [
      ["Landscape", "landscape"],
      ["VOCALOID", "VOCALOID"],
      ["初音ミク", "Hatsune Miku"],
    ] as const;
    const answer = illustAnswer({ ...LANDSCAPE, tags }, null, { english: true });
    expect(artworkOf(answer)?.tags.map(({ translation }) => translation)).toEqual([
      null,
      null,
      "Hatsune Miku",
    ]);
  });

  it("has no file where pixiv gives none, or an address that is not pixiv's https", () => {
    const hidden = artworkOf(illustAnswer({ ...LANDSCAPE, hidden: true }, null));
    expect(hidden?.first).toMatchObject({ thumb: null, regular: null, original: null });
    const answer = illustAnswer(LANDSCAPE, null);
    const odd = artworkOf({
      ...answer,
      urls: { ...answer.urls, regular: "http://i.pximg.net/9101.jpg" },
    });
    expect(odd?.first.regular).toBeNull();
  });

  it("is none where the answer is not one", () => {
    for (const answer of [null, [], {}, "no", { id: 9101, userId: "1" }])
      expect(artworkOf(answer), `${JSON.stringify(answer)}`).toBeNull();
  });

  it("has its images, each of its own size", () => {
    expect(
      picturesOf(pagesAnswer(SET))?.map(({ width, height }) => [width, height]),
    ).toEqual(SET.images);
    expect(picturesOf([])).toBeNull();
    expect(picturesOf({ error: true })).toBeNull();
  });

  it("has its frames where it is a ugoira", () => {
    const ugoira = ugoiraOf(ugoiraAnswer(UGOIRA));
    expect(ugoira).toMatchObject({ type: "image/png", frames: { length: 4 } });
    expect(ugoira?.frames[1]).toEqual({ file: "000001.png", delay: 80 });
    expect(ugoiraOf({ ...ugoiraAnswer(UGOIRA), frames: [] })).toBeNull();
    expect(ugoiraOf({ ...ugoiraAnswer(UGOIRA), src: null })).toBeNull();
  });
});

describe("which file is shown", () => {
  it("is the original where the frame is more than 15 % larger than 1200, or always", () => {
    expect(wantsOriginal({ width: 1380, height: 900 }, "auto")).toBe(false);
    expect(wantsOriginal({ width: 1381, height: 900 }, "auto")).toBe(true);
    // The longer side counts, whichever it is.
    expect(wantsOriginal({ width: 800, height: 1381 }, "auto")).toBe(true);
    expect(wantsOriginal({ width: 300, height: 200 }, "original")).toBe(true);
  });

  it("is a ugoira's larger zip by the same rule, of 600", () => {
    const ugoira = ugoiraOf(ugoiraAnswer(UGOIRA));
    if (!ugoira) throw new Error("no ugoira");
    expect(zipOf(ugoira, { width: 690, height: 400 }, "auto")).toBe(ugoira.src);
    expect(zipOf(ugoira, { width: 691, height: 400 }, "auto")).toBe(ugoira.originalSrc);
    expect(zipOf(ugoira, { width: 300, height: 200 }, "original")).toBe(
      ugoira.originalSrc,
    );
    expect(
      zipOf({ ...ugoira, originalSrc: null }, { width: 900, height: 600 }, "original"),
    ).toBe(ugoira.src);
  });
});

it("loads the works around the one shown, the nearest first and the next before the previous", () => {
  expect(around(5, 20, 2)).toEqual([6, 4, 7, 3]);
  expect(around(0, 3, 2)).toEqual([1, 2]);
  expect(around(2, 3, 2)).toEqual([1, 0]);
  expect(around(5, 20, 0)).toEqual([]);
});
