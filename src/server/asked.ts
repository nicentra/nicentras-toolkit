// When a server of the owner's that lists a whole library (LANraragi, Shoko)
// is asked for it again: as a page that wants it is opened and the last answer
// is old, and not for a while where it did not answer.
import { isMoment } from "@/kept/record";

const MINUTE = 60_000;

/** How old the last answer may be before a page has the server asked again, in ms. */
export const FRESH = 15 * MINUTE;

/** How long what did not answer is not asked again, in ms. */
export const HOLD = 5 * MINUTE;

/** How the last asking went: when, and what stood in the way, if anything did. */
export type Asked = { at: number; failed: string | null };

/** How the last asking went, by its rule: null where nothing was asked. */
export function readAsked(value: unknown): Asked | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { at, failed } = value as { at?: unknown; failed?: unknown };
  return isMoment(at)
    ? { at, failed: typeof failed === "string" ? failed : null }
    : null;
}

/** Whether `at` lies `time` or more back, or ahead, as where the clock was set back. */
export const isPast = (at: number, time: number): boolean => {
  const since = Date.now() - at;
  return since >= time || since < 0;
};

/** Whether the server is asked again, by its last answer and how the last asking went. */
export const isDue = (answer: { at: number } | null, asked: Asked | null): boolean =>
  asked?.failed ? isPast(asked.at, HOLD) : !answer || isPast(answer.at, FRESH);
