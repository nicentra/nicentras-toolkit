// What was sent from here (#105): each gallery of which the owner's torrent
// application took a torrent, or had it already, by its number, and when.
// The background script writes it down as it sends; the sites' pages read it
// and mark those galleries, and the options page counts and forgets them.
import { defineRecord, isMoment } from "@/kept/record";

/** A gallery that was sent: when, in ms since the epoch. */
export type Sent = { at: number };

/** A kept entry, by its rule: a moment. Anything else is null: not sent. */
export function readSent(value: unknown): Sent | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { at } = value as { at?: unknown };
  return isMoment(at) ? { at } : null;
}

/** The galleries that were sent, by their numbers. */
export const SENT = defineRecord("ehNhanced.sent", readSent);

/** Write down that the gallery `gid` was sent just now. */
export const noteSent = (gid: string, at = Date.now()): Promise<void> =>
  SENT.set(new Map([[gid, { at }]]));
