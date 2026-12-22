// What came of sharing a post, and of taking a share back, in words: in the
// toast on X, and in Danbooru nHanced's preview, which shares a post of X
// through this tool (`onX`: the words say where it was done). The link is
// copied before anything is done on X, so the words of a share begin with it.
import type { Outcome, Shared, Undone } from "./page/steps";

/** Why a step was not done. */
const WHY: Record<Exclude<Outcome, "done" | "already" | "off">, string> = {
  missing: "no such control of X's was found",
  slow: "X did not answer in time",
};

/** Clauses as one, without a comma before the last "and" unless a clause has one of its own. */
function joined(clauses: readonly string[]): string {
  if (clauses.length < 2) return clauses.join("");
  const last = clauses.at(-1);
  const rest = clauses.slice(0, -1);
  const comma = clauses.some((clause) => clause.includes(" and ")) ? "," : "";
  return `${rest.join(", ")}${comma} and ${last}`;
}

const who = (name: string | null) => (name ? `@${name}` : "the poster");

/**
 * What came of a share: "Copied the link, liked, reposted and followed
 * @name.", or on X (`onX`) "Copied the link, liked and reposted on X, and
 * followed @name."; then what was so already, and what was not done and why.
 */
export function sharedWords(shared: Shared, { onX = false } = {}): string {
  if (shared.signedOut)
    return onX
      ? "Copied the link. X is signed out in Firefox's tabs outside containers, so nothing was done on X: sign in to X there."
      : "Copied the link. X is signed out, so nothing else was done: sign in to like, repost and follow.";
  const { like, repost, follow, name } = shared;

  const done = [like === "done" && "liked", repost === "done" && "reposted"].filter(
    (clause): clause is string => !!clause,
  );
  const followed = follow === "done" ? `followed ${who(name)}` : null;
  let first: string;
  if (onX && done.length)
    // "Copied the link, liked and reposted on X, and followed @name."
    first = `Copied the link, ${joined(done)} on X${followed ? `, and ${followed}` : ""}`;
  else first = joined(["Copied the link", ...done, ...(followed ? [followed] : [])]);
  const sentences = [`${first}.`];

  const already = [
    like === "already" && "liked",
    repost === "already" && "reposted",
  ].filter((clause): clause is string => !!clause);
  if (already.length) sentences.push(`It was ${joined(already)} already.`);
  if (follow === "already") sentences.push(`You follow ${who(name)} already.`);

  for (const [outcome, what] of [
    [like, "Not liked"],
    [repost, "Not reposted"],
    [follow, `${who(name)} not followed`],
  ] as const) {
    if (outcome === "missing" || outcome === "slow")
      sentences.push(`${capital(what)}: ${WHY[outcome]}.`);
  }
  return sentences.join(" ");
}

/**
 * What came of taking a share back: "Took back the like and the repost.",
 * on X "… on X."; then what was not there, and what was not done and why.
 */
export function undoneWords(undone: Undone, { onX = false } = {}): string {
  if (undone.signedOut)
    return onX
      ? "X is signed out in Firefox's tabs outside containers, so nothing was taken back on X: sign in to X there."
      : "X is signed out, so nothing was taken back: sign in first.";
  const { like, repost } = undone;
  const sentences: string[] = [];

  const done = [
    like === "done" && "the like",
    repost === "done" && "the repost",
  ].filter((clause): clause is string => !!clause);
  if (done.length) sentences.push(`Took back ${joined(done)}${onX ? " on X" : ""}.`);

  const not = [
    like === "already" && "liked",
    repost === "already" && "reposted",
  ].filter((clause): clause is string => !!clause);
  if (not.length === 2) sentences.push("It was neither liked nor reposted.");
  else if (not.length) sentences.push(`It was not ${not[0]}.`);

  for (const [outcome, what] of [
    [like, "The like was not taken back"],
    [repost, "The repost was not taken back"],
  ] as const) {
    if (outcome === "missing" || outcome === "slow")
      sentences.push(`${what}: ${WHY[outcome]}.`);
  }
  return sentences.join(" ");
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
