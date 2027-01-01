// What the preview loads before the owner goes to it: the works around the
// one shown, or the one the pointer rests on, asked of pixiv, and their
// pictures. What is near is the caller's plan (`plan.ts`), worked out anew
// whenever something came; this holds it to its limits, so that it is never
// in the way of what is shown, which does not wait in this queue: the nearest
// first, only so many at a time, pictures at a low priority, and what is no
// longer near let go of.
//
// pixiv is not pressed: where it refuses one of these questions, whichever
// way, nothing more is asked ahead for a minute, nor is a picture loaded that
// pixiv has not named.
import { loadZip } from "./ugoira";

/** A question to pixiv: what it is asked once by, and the asking, which gives null where pixiv gave nothing. */
export type Question = { key: string; ask: () => Promise<unknown> };

/** A file of pixiv's picture server. */
export type NearFile = {
  address: string;
  /** Worked out from a thumbnail's address, and not said by pixiv: where there is none, nothing is said. */
  guess?: boolean;
  /** It is what is shown as soon as it is there. */
  shown?: boolean;
  /** A ugoira's frames, not a picture. */
  zip?: boolean;
};

/** What is near, the nearest first. */
export type Plan = { questions: Question[]; files: NearFile[] };

export type Ahead = {
  /** Load by `plan` from now on, in place of the one before. */
  follow(plan: () => Plan): void;
  /** Whether a file is there, or under way. */
  has(address: string): boolean;
  /** A ugoira's zip, by what was loaded ahead where it was, for who shows it now: `signal` lets go of it. */
  zip(address: string, signal: AbortSignal): Promise<Blob>;
  /** Let go of everything. */
  stop(): void;
};

/** How many questions and how many files are under way at a time. */
const ASKING = 4;
const LOADING = 6;

/** How long nothing is asked ahead once pixiv refused, in ms. */
const QUIET = 60_000;

/** A file loaded ahead. */
type Loaded = {
  state: "loading" | "there" | "failed";
  blob?: Promise<Blob>;
  letGo: () => void;
};

export function createAhead({
  load = loadZip,
}: {
  /** Load a ugoira's zip: the browser's `fetch`, or a test's. */
  load?: (address: string, signal: AbortSignal) => Promise<Blob>;
} = {}): Ahead {
  let plan: (() => Plan) | null = null;
  const asking = new Set<string>();
  const files = new Map<string, Loaded>();
  let quietUntil = 0;

  function ask({ key, ask: question }: Question) {
    asking.add(key);
    const asked = question().catch(() => null);
    void asked.then((answer) => {
      asking.delete(key);
      if (answer === null) quietUntil = Date.now() + QUIET;
      fill();
    });
  }

  function bring({ address, shown, zip }: NearFile) {
    const gone = new AbortController();
    const file: Loaded = { state: "loading", letGo: () => gone.abort() };
    files.set(address, file);
    const ended = (state: "there" | "failed") => {
      if (gone.signal.aborted) return;
      file.state = state;
      fill();
    };
    if (zip) {
      file.blob = load(address, gone.signal);
      file.blob.then(
        () => ended("there"),
        () => ended("failed"),
      );
      return;
    }
    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = shown ? "high" : "low";
    image.addEventListener("load", () => ended("there"));
    image.addEventListener("error", () => ended("failed"));
    image.src = address;
    // Without its address, one that is still loading is let go of.
    gone.signal.addEventListener("abort", () => image.removeAttribute("src"));
  }

  /** Let go of what is no longer near, and begin what there is room for. */
  function fill() {
    if (!plan) return;
    const quiet = Date.now() < quietUntil;
    const near = plan();
    const wanted = new Set(near.files.map(({ address }) => address));
    for (const [address, file] of files) {
      if (wanted.has(address)) continue;
      files.delete(address);
      file.letGo();
    }
    for (const question of quiet ? [] : near.questions) {
      if (asking.size >= ASKING) break;
      if (!asking.has(question.key)) ask(question);
    }
    let loading = [...files.values()].filter(({ state }) => state === "loading").length;
    for (const file of near.files) {
      if (loading >= LOADING) break;
      if (files.has(file.address) || (quiet && file.guess)) continue;
      bring(file);
      loading++;
    }
  }

  return {
    follow(next) {
      plan = next;
      fill();
    },
    has: (address) => files.has(address),
    zip(address, signal) {
      const file = files.get(address);
      if (!file?.blob || file.state === "failed") return load(address, signal);
      // It is the one shown from now on, and no longer one of these.
      files.delete(address);
      signal.addEventListener("abort", file.letGo);
      return file.blob;
    },
    stop() {
      plan = null;
      for (const file of files.values()) file.letGo();
      files.clear();
    },
  };
}
