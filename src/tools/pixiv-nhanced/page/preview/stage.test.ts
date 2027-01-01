// The stage's own arithmetic, on a stage whose size a test gives it, as
// happy-dom lays nothing out.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createStage } from "./stage";
import type { Picture } from "./work";

afterEach(() => document.body.replaceChildren());

/** A stage of `width` by `height`, with the room the strip takes at its right where there is one. */
function stage({ width = 1280, height = 853, right = 72 } = {}) {
  const made = createStage({
    quality: () => "auto",
    zip: () => Promise.reject(new Error("No zip is asked for here.")),
    onAnimation: vi.fn<() => void>(),
  });
  const { element } = made;
  element.style.padding = `20px ${right}px 20px 72px`;
  Object.defineProperties(element, {
    clientWidth: { value: width },
    clientHeight: { value: height },
  });
  document.body.append(element);
  const frame = element.querySelector(".pnx-lb-frame") as HTMLElement;
  return {
    ...made,
    frame: () => {
      const { width: wide, height: high, translate } = frame.style;
      return [wide, high, translate];
    },
  };
}

const picture = (width: number, height: number): { picture: Picture } => ({
  picture: {
    thumb: null,
    regular: "https://i.pximg.net/regular.jpg",
    original: null,
    width,
    height,
  },
});
const THUMBNAIL = "https://i.pximg.net/thumbnail.jpg";
/** How wide the stage's padding is at its right beside a strip. */
const BESIDE = 168;

describe("the frame", () => {
  it("stands in the window's middle beside the strip too, where the picture fits there", () => {
    const beside = stage({ right: BESIDE });
    beside.show(picture(1000, 1400), THUMBNAIL);
    // Its room is 48 px left of the window's middle.
    expect(beside.frame()).toEqual(["581px", "813px", "48px"]);

    const alone = stage();
    alone.show(picture(1000, 1400), THUMBNAIL);
    expect(alone.frame()).toEqual(["581px", "813px", "0px"]);
  });

  it("is moved only by what a wide picture needs beside the strip", () => {
    const beside = stage({ right: BESIDE });
    beside.show(picture(1000, 800), THUMBNAIL);
    expect(beside.frame()).toEqual(["1000px", "800px", "20px"]);
    beside.show(picture(1600, 900), THUMBNAIL);
    expect(beside.frame()).toEqual(["1040px", "585px", "0px"]);
  });

  it("is a tile while the thumbnail alone is known, and the image's own shape once that is", () => {
    const alone = stage();
    alone.wait(THUMBNAIL, { width: 250, height: 250, known: false });
    expect(alone.frame()).toEqual(["480px", "480px", "0px"]);
    alone.wait(THUMBNAIL, { width: 480, height: 960, known: false });
    expect(alone.frame()).toEqual(["240px", "480px", "0px"]);
    alone.wait(THUMBNAIL, { width: 1000, height: 1400, known: true });
    expect(alone.frame()).toEqual(["581px", "813px", "0px"]);
  });

  it("is a smaller tile in a window that has no room for it", () => {
    const alone = stage({ width: 560, height: 340 });
    alone.wait(THUMBNAIL, { width: 250, height: 250, known: false });
    expect(alone.frame()).toEqual(["300px", "300px", "0px"]);
  });
});
