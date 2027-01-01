// How long ago the last visit of the feed was, and how many works are new
// since, in words (#108).

/** A day's number in the browser's own time, so that yesterday is the day before, whatever the hour. */
const dayOf = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;

const two = (number: number) => String(number).padStart(2, "0");

/** The day of a moment, seen from `now`, and the time of day it was. */
function when(
  at: number,
  now: number,
): { day: string | null; on: string; time: string } {
  const date = new Date(at);
  const today = new Date(now);
  const time = `${two(date.getHours())}:${two(date.getMinutes())}`;
  const ago = dayOf(today) - dayOf(date);
  if (ago <= 0) return { day: null, on: "today", time };
  if (ago === 1) return { day: "yesterday", on: "yesterday", time };
  const day = date.toLocaleDateString(
    "en-GB",
    ago < 7
      ? { weekday: "long" }
      : {
          day: "numeric",
          month: "long",
          year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
        },
  );
  return { day, on: `on ${day}`, time };
}

/** What the mark at the first old work says: "You were here yesterday at 21:40". */
export function markWords(at: number, now: number): string {
  const { on, time } = when(at, now);
  return `You were here ${on} at ${time}`;
}

/** How many works are new: a number, or more than that, where no old work was come to yet. */
export type Count = { fresh: number; more: boolean };

/**
 * What stands beside the feed's heading: "12 new since yesterday", "More than
 * 60 new", "Nothing new since yesterday at 21:40"; or null where nothing can
 * be said, as on a second page opened by itself that begins with an old work.
 */
export function countWords(
  { fresh, more }: Count,
  at: number,
  now: number,
): string | null {
  const count = fresh.toLocaleString("en");
  if (more) return fresh ? `More than ${count} new` : null;
  const { day, time } = when(at, now);
  if (fresh) return `${count} new since ${day ?? time}`;
  return `Nothing new since ${day ? `${day} at ${time}` : time}`;
}

/** What the preview says as → goes from the last new work on to the first old one. */
export const LAST_NEW = "That was the last new work.";
