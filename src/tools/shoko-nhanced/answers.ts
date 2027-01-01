// What the owner answered to "Maybe this one?" (#129): of a series' name on a
// site, which series of their Shoko it is, or that it is none of them. They
// are few, as each is a click, and are kept under one key until the owner
// takes one back in the popup or forgets them all on the options page.
import { storage } from "#imports";
import { numberOf, recordOf } from "./series";
import type { Answer, Answers } from "./tell";

const KEY = "local:shokoNhanced.answers";

const numbers = (value: unknown): number[] =>
  (Array.isArray(value) ? value : []).filter((one) => numberOf(one) !== null);

function readAnswer(value: unknown): Answer | null {
  const { is, not } = recordOf(value);
  const one = numberOf(is);
  if (one !== null) return { is: one };
  const none = numbers(not);
  return none.length ? { not: none } : null;
}

/** The answers as they are kept, each by its rule: one that is none is passed over. */
export function readAnswers(value: unknown): Answers {
  return Object.fromEntries(
    Object.entries(recordOf(value)).flatMap(([key, given]) => {
      const answer = readAnswer(given);
      return answer ? [[key, answer]] : [];
    }),
  );
}

const ITEM = storage.defineItem<Answers>(KEY, { fallback: {} });

/** The owner's answers, for a reader: how they are read, and heard of as they change. */
export const ANSWERS = {
  get: async (): Promise<Answers> => readAnswers(await ITEM.getValue()),
  watch: (heard: (answers: Answers) => void): (() => void) =>
    ITEM.watch((value) => heard(readAnswers(value))),
};

/** The writes, one after the other, so that none is lost. */
let writing: Promise<void> = Promise.resolve();

function change(by: (answers: Record<string, Answer>) => void): Promise<void> {
  writing = writing
    .catch(() => undefined)
    .then(async () => {
      const answers = { ...(await ANSWERS.get()) };
      by(answers);
      await ITEM.setValue(answers);
    });
  return writing;
}

/** Keep `given`, each over what was answered of its name before. */
export const keepAnswers = (given: Answers): Promise<void> =>
  change((answers) => Object.assign(answers, given));

/** Take back what was answered of `keys`: they are asked about again. */
export const takeBack = (keys: readonly string[]): Promise<void> =>
  change((answers) => {
    for (const key of keys) delete answers[key];
  });

/** Forget every answer. */
export const forgetAnswers = (): Promise<void> =>
  change((answers) => {
    for (const key of Object.keys(answers)) delete answers[key];
  });
