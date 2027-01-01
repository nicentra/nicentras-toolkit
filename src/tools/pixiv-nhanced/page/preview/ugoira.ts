// A ugoira, pixiv's animation, played in a `<canvas>` as pixiv plays it: its
// zip is loaded whole, then each frame is shown for its own time, over and
// over. A frame is decoded as it is about to be shown, one ahead, and let go
// of once it was drawn: all of a large one's would take a gigabyte.
import type { Ugoira } from "./work";
import { filesOf, ZipError } from "./zip";

export type Animation = {
  readonly playing: boolean;
  toggle(): void;
  /** Stop it for good: its loading, its clock and its frames. */
  stop(): void;
};

/** A frame as it is drawn: the browser's `ImageBitmap`, or a test's. */
export type Frame = { width: number; height: number; close(): void };

/** How long a frame is shown that says nothing of it, in ms, as pixiv's are at the least. */
const DELAY = 60;

/** Load a ugoira's zip: it carries the page's address, as pixiv's pictures want it, and no cookie. */
export async function loadZip(url: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(url, { credentials: "omit", signal });
  if (!response.ok) throw new Error(`pixiv answered ${response.status}`);
  return response.blob();
}

/** Play `ugoira` from its zip `url` on `canvas`. */
export function play<F extends Frame = ImageBitmap>({
  canvas,
  ugoira,
  url,
  onReady,
  onFailed,
  onChange,
  zip = loadZip,
  decode = (file) => createImageBitmap(file) as Promise<Frame> as Promise<F>,
  draw = (frame) =>
    canvas.getContext("2d")?.drawImage(frame as unknown as CanvasImageSource, 0, 0),
}: {
  canvas: HTMLCanvasElement;
  ugoira: Ugoira;
  url: string;
  /** Told once the first frame is drawn. */
  onReady: () => void;
  /** Told why it does not play, in words that go on from "can't be played: ". */
  onFailed: (why: string) => void;
  /** Told as it plays or pauses. */
  onChange: () => void;
  zip?: (url: string, signal: AbortSignal) => Promise<Blob>;
  decode?: (file: Blob) => Promise<F>;
  draw?: (frame: F) => void;
}): Animation {
  const gone = new AbortController();
  let files: Blob[] = [];
  let playing = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The frame to be drawn next, decoded or being so. */
  let next: { at: number; frame: Promise<F> } | null = null;
  /** When the next frame is due, by `performance.now()`: null before the first. */
  let due: number | null = null;
  let stepping = false;

  const letGo = (ahead: typeof next) => {
    ahead?.frame.then(
      (frame) => frame.close(),
      () => undefined,
    );
  };

  const fail = (why: string) => {
    if (gone.signal.aborted) return;
    stop();
    onFailed(why);
  };
  const failed = (error: unknown) =>
    fail(error instanceof ZipError ? error.message : "a frame of it could not be read");

  const ready = (at: number) => {
    const frame = decode(files[at] as Blob);
    // It is awaited as it is due: until then, a failure is nobody's.
    frame.catch(() => undefined);
    next = { at, frame };
  };

  /** Draw the next frame, and the one after it once this one's time is up. */
  async function step() {
    const shown = next;
    // Paused and played again while a frame is decoded: that one goes on.
    if (!shown || stepping) return;
    stepping = true;
    const frame = await shown.frame.finally(() => {
      stepping = false;
    });
    if (gone.signal.aborted) return;
    if (canvas.width !== frame.width) canvas.width = frame.width;
    if (canvas.height !== frame.height) canvas.height = frame.height;
    draw(frame);
    frame.close();
    if (due === null) onReady();
    // A frame that came late is no reason to rush the ones after it.
    const now = performance.now();
    const from = due === null || now - due > DELAY ? now : due;
    due = from + (ugoira.frames[shown.at]?.delay || DELAY);
    ready((shown.at + 1) % files.length);
    if (playing) wait();
  }

  function wait() {
    clearTimeout(timer);
    timer = setTimeout(
      () => void step().catch(failed),
      Math.max(0, (due ?? 0) - performance.now()),
    );
  }

  async function begin() {
    let packed: Blob;
    try {
      packed = await zip(url, gone.signal);
    } catch {
      fail("its file could not be loaded");
      return;
    }
    const found = await filesOf(packed);
    if (gone.signal.aborted) return;
    files = ugoira.frames.map(({ file }) => {
      const frame = found.get(file);
      if (!frame) throw new ZipError("a frame is missing in its file");
      return frame.slice(0, frame.size, ugoira.type);
    });
    ready(0);
    await step();
  }
  void begin().catch(failed);

  function stop() {
    if (gone.signal.aborted) return;
    gone.abort();
    clearTimeout(timer);
    letGo(next);
    next = null;
    files = [];
    playing = false;
  }

  return {
    get playing() {
      return playing;
    },
    toggle() {
      if (gone.signal.aborted) return;
      playing = !playing;
      clearTimeout(timer);
      // Until its first frame is there, it has only to know whether to go on.
      if (playing && due !== null) {
        due = performance.now();
        wait();
      }
      onChange();
    },
    stop,
  };
}
