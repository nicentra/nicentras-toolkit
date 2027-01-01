// The stage of the preview: the frame that holds one image, in the image's
// own proportions and never larger than it is; its thumbnail standing in
// until it is there; and a word over it where something is under way or went
// wrong. An image shows as pixiv's `regular` at once, and its original comes
// in its place once that has loaded, where it is wanted; a ugoira shows its
// still, then plays.
import { fit } from "@/page/fit";
import { h } from "@/page/h";
import type { ImageQuality } from "../../settings";
import { type Animation, play } from "./ugoira";
import { type Artwork, type Picture, type Ugoira, wantsOriginal, zipOf } from "./work";

/** What the stage shows: an image, or a ugoira by its still and its frames. */
export type Shown = {
  picture: Picture;
  /** Its frames, asked of pixiv as they are wanted, where it is a ugoira. */
  ugoira?: () => Promise<Ugoira | null>;
};

/** A size: pixiv's word of the image's own, or (`known` is false) its thumbnail's. */
export type Size = { width: number; height: number; known: boolean };

export type Stage = {
  /** What is laid out as the stage: the frame, and what the preview puts beside it. */
  element: HTMLElement;
  readonly animation: Animation | null;
  /** Whether it says why nothing is shown. */
  readonly failed: boolean;
  /** Show a thumbnail alone, in the image's size where that is known. */
  wait(thumbnail: string, size: Size): void;
  /** Show an image, with `thumbnail` standing in for it until it is there. */
  show(shown: Shown, thumbnail: string): void;
  /** Say something over what is shown: nothing takes it away. */
  say(words: string): void;
  /** Say why nothing is shown. */
  fail(words: string): void;
  /** Fit the frame into the stage, as the window or the room beside it changed. */
  layout(): void;
  /** The zip that a ugoira would be played from in this window. */
  zipOf(work: Artwork, ugoira: Ugoira): string;
  /** Let go of everything that is shown or being loaded. */
  clear(): void;
};

/** An image's own size, as pixiv says it. */
export const sizeOf = ({ width, height }: Picture): Size => ({
  width: width || 1,
  height: height || 1,
  known: !!(width && height),
});

/**
 * How large the thumbnail of an image is shown while the image's own shape is
 * not known, in px: a calm tile, and not a small square blown up to the
 * stage's height, which then takes another shape.
 */
const TILE = 480;

/** The class of a stage that has the strip of a work's images beside the picture. */
export const SET = "pnx-lb-set";

/**
 * How far right of the middle of its room a frame stands, where the room is
 * `off` px left of the window's middle, as the strip takes some at its right:
 * in the window's middle where it fits there, else as near as it does.
 */
const toMiddle = (room: number, width: number, off: number) =>
  Math.min(off, Math.max(0, (room - width) / 2));

const MISSING = "The picture isn’t available. Open the artwork to view it.";

export function createStage({
  quality,
  zip,
  onAnimation,
}: {
  /** The image quality as it is kept now. */
  quality: () => ImageQuality;
  /** Load a ugoira's zip. */
  zip: (url: string, signal: AbortSignal) => Promise<Blob>;
  /** Told as a ugoira begins, plays, pauses or ends. */
  onAnimation: () => void;
}): Stage {
  const placeholder = h("img", { class: "pnx-lb-placeholder", alt: "" });
  const message = h("div", { class: "pnx-lb-message", role: "status" });
  const frame = h("div", { class: "pnx-lb-frame" }, [
    placeholder,
    h("div", { class: "pnx-lb-spinner" }),
    message,
  ]);
  const element = h("div", { class: "pnx-lb-stage" }, frame);

  /** The size the frame takes: never larger than the image, once its own is known. */
  let size: Size = { width: 1, height: 1, known: false };
  let shown: Shown | null = null;
  let regular: HTMLImageElement | null = null;
  let original: HTMLImageElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let animation: Animation | null = null;
  /** Counts what is shown: whatever comes late is for what was shown before. */
  let turn = 0;

  function frameSize() {
    const { width, height, known } = size;
    if (known || shown) return fit(element, width, height, known);
    const scale = TILE / Math.max(width, height);
    return fit(element, width * scale, height * scale);
  }

  function layout() {
    const { width, height } = frameSize();
    frame.style.width = `${width}px`;
    frame.style.height = `${height}px`;
    const style = getComputedStyle(element);
    const left = Number.parseFloat(style.paddingLeft) || 0;
    const right = Number.parseFloat(style.paddingRight) || 0;
    const room = element.clientWidth - left - right;
    frame.style.translate = `${toMiddle(room, width, (right - left) / 2)}px`;
    // A larger window may want more detail.
    if (regular?.classList.contains("pnx-loaded")) bringOriginal();
  }

  function clear() {
    turn++;
    animation?.stop();
    for (const image of [regular, original]) {
      // Without its address, a file that is still loading is let go of.
      image?.removeAttribute("src");
      image?.remove();
    }
    canvas?.remove();
    const played = !!animation;
    shown = null;
    regular = null;
    original = null;
    canvas = null;
    animation = null;
    frame.classList.remove("pnx-ready", "pnx-failed");
    message.textContent = "";
    if (played) onAnimation();
  }

  const standIn = (src: string) => {
    if (src) placeholder.src = src;
    else placeholder.removeAttribute("src");
  };

  const ready = (media: HTMLElement) => {
    media.classList.add("pnx-loaded");
    frame.classList.add("pnx-ready");
  };

  const say = (words: string) => {
    message.textContent = words;
  };
  const fail = (words: string) => {
    frame.classList.add("pnx-failed");
    say(words);
  };

  const layer = (src: string, priority: "high" | "auto") => {
    const image = h("img", { class: "pnx-lb-media", alt: "" });
    image.decoding = "async";
    // Before the pictures loaded ahead, which are of a low one.
    image.fetchPriority = priority;
    image.src = src;
    return image;
  };

  /** Load the original, where the frame wants it, and put it over the smaller picture once it is there. */
  function bringOriginal() {
    const picture = shown?.picture;
    if (!picture?.regular || !picture.original || original || shown?.ugoira) return;
    if (!wantsOriginal(frameSize(), quality())) return;
    const now = turn;
    const image = layer(picture.original, "auto");
    original = image;
    // Where it does not come, the smaller one stays.
    image.addEventListener("load", () => {
      if (now !== turn) return;
      frame.insertBefore(image, message);
      ready(image);
    });
  }

  function showPicture({ picture }: Shown) {
    const file = picture.regular ?? picture.original;
    if (!file) {
      fail(MISSING);
      return;
    }
    const now = turn;
    const image = layer(file, "high");
    regular = image;
    frame.insertBefore(image, message);
    image.addEventListener("load", () => {
      if (now !== turn) return;
      ready(image);
      bringOriginal();
    });
    image.addEventListener("error", () => {
      if (now === turn) fail("The file failed to load.");
    });
  }

  async function playUgoira(frames: () => Promise<Ugoira | null>) {
    const now = turn;
    const ugoira = await frames();
    if (now !== turn) return;
    const unplayable = (why: string) =>
      say(`The animation can’t be played: ${why}. Open the artwork to view it.`);
    if (!ugoira) {
      unplayable("pixiv did not give its frames");
      return;
    }
    const on = h("canvas", { class: "pnx-lb-media" });
    canvas = on;
    animation = play({
      canvas: on,
      ugoira,
      url: zipOf(ugoira, frameSize(), quality()),
      zip,
      onReady: () => {
        frame.insertBefore(on, message);
        ready(on);
      },
      onFailed: (why) => {
        animation = null;
        onAnimation();
        unplayable(why);
      },
      onChange: onAnimation,
    });
    onAnimation();
  }

  return {
    element,
    get animation() {
      return animation;
    },
    get failed() {
      return frame.classList.contains("pnx-failed");
    },
    wait(thumbnail, as) {
      clear();
      standIn(thumbnail);
      size = as;
      layout();
    },
    show(now, thumbnail) {
      clear();
      shown = now;
      standIn(thumbnail);
      size = sizeOf(now.picture);
      layout();
      showPicture(now);
      if (now.ugoira) void playUgoira(now.ugoira);
    },
    say,
    fail,
    layout,
    zipOf({ first }, ugoira) {
      // A ugoira has one image, and so the whole stage: no strip beside it.
      const beside = element.classList.contains(SET);
      element.classList.remove(SET);
      const frameOf = fit(element, first.width || 1, first.height || 1);
      element.classList.toggle(SET, beside);
      return zipOf(ugoira, frameOf, quality());
    },
    clear,
  };
}
