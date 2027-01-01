import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { madeImages } from "../../../../test/images";
import { createAhead, type NearFile, type Plan } from "./ahead";

let made: ReturnType<typeof madeImages>;
beforeEach(() => {
  made = madeImages();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

const file = (at: number | string, as: Partial<NearFile> = {}): NearFile => ({
  address: `https://i.pximg.net/${at}.jpg`,
  ...as,
});
/** The names of the pictures that have been begun, whether let go of or not. */
const begun = () => made.images.map(({ address }) => nameOf(address));
const held = () =>
  made.images
    .filter(({ image }) => image.hasAttribute("src"))
    .map(({ address }) => nameOf(address));
const nameOf = (address: string) => /([^/]+)\.jpg$/.exec(address)?.[1];
const ends = (at: number, how: "load" | "error") =>
  made.images[at]?.image.dispatchEvent(new Event(how));

/** Questions that are answered as the test says, and leave the plan once they were. */
function questions(count: number) {
  const asked: number[] = [];
  const answers = new Map<number, (answer: unknown) => void>();
  const answered = new Set<number>();
  return {
    asked,
    plan: () =>
      Array.from({ length: count }, (_, at) => at)
        .filter((at) => !answered.has(at))
        .map((at) => ({
          key: `work ${at}`,
          ask: () => {
            asked.push(at);
            return new Promise((resolve) => answers.set(at, resolve));
          },
        })),
    answer: async (at: number, answer: unknown = {}) => {
      if (answer !== null) answered.add(at);
      answers.get(at)?.(answer);
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

const only = (plan: Partial<Plan>) => () => ({ questions: [], files: [], ...plan });

describe("the questions asked ahead", () => {
  it("are asked in their order, four at a time, and each once", async () => {
    const ahead = createAhead();
    const { asked, plan, answer } = questions(7);
    const follow = () => ahead.follow(() => ({ questions: plan(), files: [] }));
    follow();
    follow();
    expect(asked).toEqual([0, 1, 2, 3]);

    await answer(2);
    expect(asked).toEqual([0, 1, 2, 3, 4]);
    await answer(0);
    await answer(1);
    expect(asked).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("stop for a minute once pixiv refuses one, with every picture it has not named", async () => {
    const ahead = createAhead();
    const { asked, plan, answer } = questions(6);
    const follow = (...files: NearFile[]) =>
      ahead.follow(() => ({ questions: plan(), files }));
    follow();
    await answer(1, null);
    await answer(0);
    follow(file("guessed", { guess: true }), file("named"));
    expect(asked).toEqual([0, 1, 2, 3]);
    expect(begun()).toEqual(["named"]);

    vi.advanceTimersByTime(59_000);
    follow(file("guessed", { guess: true }));
    expect(asked).toHaveLength(4);
    vi.advanceTimersByTime(1_000);
    follow(file("guessed", { guess: true }));
    expect(asked).toEqual([0, 1, 2, 3, 1, 4]);
    expect(begun()).toEqual(["named", "guessed"]);
  });

  it("are no more once the preview closed", async () => {
    const ahead = createAhead();
    const { asked, plan, answer } = questions(6);
    ahead.follow(() => ({ questions: plan(), files: [file(1)] }));
    ahead.stop();
    await answer(0);
    expect(asked).toEqual([0, 1, 2, 3]);
    expect(held()).toEqual([]);
  });
});

describe("the files loaded ahead", () => {
  const eight = Array.from({ length: 8 }, (_, at) => file(at));

  it("are loaded in their order, six at a time, after what is shown", () => {
    const ahead = createAhead();
    ahead.follow(only({ files: eight }));
    expect(begun()).toEqual(["0", "1", "2", "3", "4", "5"]);
    expect(made.images[0]?.image.fetchPriority).toBe("low");

    ends(3, "load");
    expect(begun()).toEqual(["0", "1", "2", "3", "4", "5", "6"]);
    expect(held()).toHaveLength(7);
  });

  it("are let go of once they are no longer near, and make room", () => {
    const ahead = createAhead();
    ahead.follow(only({ files: eight.slice(0, 6) }));
    ahead.follow(only({ files: [file(5), file("new")] }));
    expect(held()).toEqual(["5", "new"]);
    expect(ahead.has(file(5).address)).toBe(true);
    expect(ahead.has(file(0).address)).toBe(false);
  });

  it("are passed over where a guess finds none, and not loaded again", () => {
    const ahead = createAhead();
    const files = [file("guessed", { guess: true }), ...eight];
    ahead.follow(only({ files }));
    ends(0, "error");
    expect(begun()).toEqual(["guessed", "0", "1", "2", "3", "4", "5"]);
    ahead.follow(only({ files }));
    expect(begun()).toHaveLength(7);
  });

  it("go first where they are what is shown as soon as they are there", () => {
    createAhead().follow(only({ files: [file(1, { guess: true, shown: true })] }));
    expect(made.images[0]?.image.fetchPriority).toBe("high");
  });
});

describe("a ugoira's zip", () => {
  const zip = file("frames", { zip: true });

  function loading() {
    const asked: {
      signal: AbortSignal;
      end: (blob: Blob) => void;
      fail: () => void;
    }[] = [];
    const load = (_: string, signal: AbortSignal) =>
      new Promise<Blob>((end, reject) => {
        asked.push({ signal, end, fail: () => reject(new Error("no answer")) });
      });
    return { asked, ahead: createAhead({ load }) };
  }

  it("is handed to who shows it, loaded once, and is then theirs to let go of", async () => {
    const { asked, ahead } = loading();
    ahead.follow(only({ files: [zip] }));
    const shown = new AbortController();
    const taken = ahead.zip(zip.address, shown.signal);
    // It is the one shown now: what is near is another.
    ahead.follow(only({}));
    expect(asked).toHaveLength(1);
    expect(asked[0]?.signal.aborted).toBe(false);
    const blob = new Blob(["frames"]);
    asked[0]?.end(blob);
    expect(await taken).toBe(blob);

    shown.abort();
    expect(asked[0]?.signal.aborted).toBe(true);
  });

  it("is loaded anew where it did not come ahead, and let go of where it is no longer near", async () => {
    const { asked, ahead } = loading();
    ahead.follow(only({ files: [zip] }));
    asked[0]?.fail();
    await vi.advanceTimersByTimeAsync(0);
    void ahead.zip(zip.address, new AbortController().signal);
    expect(asked).toHaveLength(2);

    const other = file("other", { zip: true });
    ahead.follow(only({ files: [other] }));
    ahead.follow(only({}));
    expect(asked[2]?.signal.aborted).toBe(true);
  });
});
