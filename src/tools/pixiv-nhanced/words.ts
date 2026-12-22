// What came of sharing a work, and of taking a share back, in words: in the
// toast on pixiv, and in Danbooru nHanced's preview, which shares a work on
// pixiv through this tool (`onPixiv`: the words say where it was done). The
// link is copied before anything is done on pixiv, so the words of a share
// begin with it.
import type { Outcome, Shared, Undone } from "./page/steps";

/** Why a step was not done. */
const WHY: Record<Exclude<Outcome, "done" | "already" | "off">, string> = {
  missing: "no Follow button was found on pixiv's page",
  slow: "pixiv did not answer in time",
  refused: "pixiv refused it",
};

/** Clauses as one, without a comma before the last "and" unless a clause has one of its own. */
function joined(clauses: readonly string[]): string {
  if (clauses.length < 2) return clauses.join("");
  const last = clauses.at(-1);
  const rest = clauses.slice(0, -1);
  const comma = clauses.some((clause) => clause.includes(" and ")) ? "," : "";
  return `${rest.join(", ")}${comma} and ${last}`;
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** What stood in the way before any step, where the page could not begin. */
function notBegun(
  end: { signedOut: true } | { unread: true } | { gone: true },
  undo: boolean,
  onPixiv: boolean,
): string {
  const copied = undo ? "" : "Copied the link. ";
  const nothing = undo ? "nothing was taken back" : "nothing else was done";
  const there = onPixiv ? "nothing was done on pixiv" : nothing;
  if ("signedOut" in end)
    return onPixiv
      ? `${copied}pixiv is signed out in Firefox's tabs outside containers, so ${there}: sign in to pixiv there.`
      : `${copied}pixiv is signed out, so ${nothing}: sign in to ${undo ? "pixiv first" : "bookmark and follow"}.`;
  if ("unread" in end) return `${copied}pixiv's page could not be read, so ${there}.`;
  return `${copied}pixiv did not give the work, so ${there}: it may be gone, or hidden from you.`;
}

/**
 * What came of a share: "Copied the link, bookmarked and followed <artist>.",
 * or on pixiv (`onPixiv`) "Copied the link, bookmarked on pixiv, and followed
 * <artist>."; then what was so already, and what was not done and why.
 */
export function sharedWords(shared: Shared, { onPixiv = false } = {}): string {
  if (!("bookmark" in shared)) return notBegun(shared, false, onPixiv);
  const { bookmark, follow, artist } = shared;
  const who = artist ?? "the artist";

  const followed = follow === "done" ? `followed ${who}` : null;
  let first: string;
  if (onPixiv && bookmark === "done")
    // "Copied the link, bookmarked on pixiv, and followed <artist>."
    first = followed
      ? `Copied the link, bookmarked on pixiv, and ${followed}`
      : "Copied the link and bookmarked on pixiv";
  else if (onPixiv && followed) first = `Copied the link and ${followed} on pixiv`;
  else
    first = joined([
      "Copied the link",
      ...(bookmark === "done" ? ["bookmarked"] : []),
      ...(followed ? [followed] : []),
    ]);
  const sentences = [`${first}.`];

  const where = onPixiv ? " on pixiv" : "";
  if (bookmark === "already") sentences.push(`It was bookmarked${where} already.`);
  if (follow === "already") sentences.push(`You follow ${who}${where} already.`);
  if (bookmark !== "done" && bookmark !== "already" && bookmark !== "off")
    sentences.push(`Not bookmarked: ${WHY[bookmark]}.`);
  if (follow !== "done" && follow !== "already" && follow !== "off")
    sentences.push(`${capital(who)} not followed: ${WHY[follow]}.`);
  return sentences.join(" ");
}

/**
 * What came of taking a share back: "Took back the bookmark.", on pixiv
 * "… on pixiv."; or that it was not bookmarked, or why it was not taken back.
 */
export function undoneWords(undone: Undone, { onPixiv = false } = {}): string {
  if (!("bookmark" in undone)) return notBegun(undone, true, onPixiv);
  const where = onPixiv ? " on pixiv" : "";
  const { bookmark } = undone;
  if (bookmark === "done") return `Took back the bookmark${where}.`;
  if (bookmark === "already" || bookmark === "off")
    return `It was not bookmarked${where}.`;
  return `The bookmark was not taken back: ${WHY[bookmark]}.`;
}
