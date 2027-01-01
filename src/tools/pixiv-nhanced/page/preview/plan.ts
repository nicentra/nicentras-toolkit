// What is likely to be gone to next, and so loaded ahead (`ahead.ts`): while
// the pointer rests on a thumbnail, its work; while a work is shown, its own
// next images, and the works around it. It is worked out from what is known
// by now: a work pixiv has not said yet is a question first, and its first
// picture is loaded by the address its thumbnail's says (`firstPicture`)
// meanwhile.
import type { NearFile, Plan, Question } from "./ahead";
import type { Artwork, Ugoira } from "./work";
import type { WorkStore } from "./work-store";

/** A work of the list: its id, and its first picture's address as its thumbnail's says it. */
export type Near = { id: string; guess: string | null };

/** How many of the images of the work shown are loaded ahead, and how many works the other way at most. */
const IMAGES = 5;
const BEHIND = 2;

type Known = Pick<
  WorkStore,
  "get" | "load" | "pictures" | "loadPictures" | "ugoira" | "loadUgoira"
>;

/** A plan being put together, in the order it is asked for what is near. */
function planner(store: Known) {
  const questions: Question[] = [];
  const files: NearFile[] = [];
  const file = (address: string | null | undefined, as: Partial<NearFile> = {}) => {
    if (address) files.push({ address, ...as });
  };
  /** What is known of a work, else the question for it. */
  const known = <T>(key: string, have: T | undefined, ask: Question["ask"]) => {
    if (!have) questions.push({ key, ask });
    return have;
  };
  const images = (id: string) =>
    known(`images ${id}`, store.pictures(id), () => store.loadPictures(id));
  const frames = (id: string) =>
    known(`frames ${id}`, store.ugoira(id), () => store.loadUgoira(id));
  /** A work and its first picture: the work, where pixiv has said it. */
  const work = ({ id, guess }: Near): Artwork | undefined => {
    const said = known(`work ${id}`, store.get(id), () => store.load(id));
    if (said) file(said.first.regular);
    else file(guess, { guess: true });
    return said;
  };
  const plan: Plan = { questions, files };
  return { plan, file, work, images, frames };
}

/** What is loaded while the pointer rests on a work's thumbnail: the work, its images, and its first picture. */
export function planResting(store: Known, near: Near): Plan {
  const { plan, work, images } = planner(store);
  if (work(near)) images(near.id);
  return plan;
}

/**
 * What is loaded around the work shown, the nearest first: its own images
 * ahead and the one before, `range` works the way the owner is going and two
 * at most the other way, and of the next work what ↓ runs on into.
 */
export function planAround(
  store: Known,
  {
    near,
    index,
    at,
    step,
    range,
    zipOf,
  }: {
    /** The work at a place of the list, or null where there is none. */
    near: (place: number) => Near | null;
    /** The place of the work shown, and the image of it that is. */
    index: number;
    at: number;
    /** The way the owner is going through the list. */
    step: 1 | -1;
    range: number;
    /** The zip that a ugoira would be played from. */
    zipOf: (work: Artwork, ugoira: Ugoira) => string;
  },
): Plan {
  const { plan, file, work, images, frames } = planner(store);
  const shown = near(index);
  const own = (shown && store.pictures(shown.id)) ?? [];
  const around = (distance: number) => {
    const ahead = near(index + step * distance);
    const behind = near(index - step * distance);
    return {
      ahead: () => (ahead && distance <= range ? work(ahead) : undefined),
      behind: () => behind && distance <= Math.min(BEHIND, range) && work(behind),
    };
  };

  // pixiv is asked of the work shown already: its picture need not wait for that.
  if (shown && !store.get(shown.id)) file(shown.guess, { guess: true, shown: true });
  const beside = around(1);
  file(own[at + 1]?.regular);
  const next = beside.ahead();
  file(own[at - 1]?.regular);
  beside.behind();
  for (const image of own.slice(at + 2, at + 1 + IMAGES)) file(image.regular);
  if (next && step === 1) {
    if (next.ugoira) {
      const ugoira = frames(next.id);
      if (ugoira) file(zipOf(next, ugoira), { zip: true });
    } else for (const image of images(next.id)?.slice(1, 3) ?? []) file(image.regular);
  }
  for (let distance = 2; distance <= range; distance++) {
    const further = around(distance);
    further.ahead();
    further.behind();
  }
  return plan;
}
