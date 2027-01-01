// What came of sharing a post, and of taking a share back, in words: in the
// toast on Twitter, and in Danbooru nHanced's preview, which shares a post
// on Twitter through this tool (`onX`: the words say where it was done). The
// link is copied before anything is done on Twitter, so the words of a share
// begin with it. They call the site Twitter and a repost a retweet, as the
// owner does; Twitter's own controls are named in `page/x.ts` as Twitter
// names them.
import type { Outcome, Shared, Step, Undone } from "./page/steps";

/** Why a step was not done. */
const WHY: Record<Exclude<Outcome, "done" | "already" | "off">, string> = {
  missing: "no such control of Twitter's was found",
  slow: "Twitter did not answer in time",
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

/** A step of a share that is under way: "Liking…", "Following @name…". */
export function stepWords(step: Step, name: string | null): string {
  if (step === "follow") return `Following ${who(name)}…`;
  return step === "like" ? "Liking…" : "Retweeting…";
}

/** A step of taking a share back that is under way: "Taking back the like…". */
export const undoStepWords = (step: Step): string =>
  `Taking back the ${step === "like" ? "like" : "retweet"}…`;

/**
 * Whether something that was asked for was not done, which the words of a
 * share, or of its undo, say: Twitter signed out, or a step that did not
 * happen. What was so already is no failure.
 */
export function fellShort(end: Shared | Undone): boolean {
  if (end.signedOut) return true;
  const steps = [end.like, end.repost, "follow" in end ? end.follow : "off"];
  return steps.some((outcome) => outcome === "missing" || outcome === "slow");
}

/**
 * What came of a share: "Copied the link, liked, retweeted and followed
 * @name.", or on Twitter (`onX`) "Copied the link, liked and retweeted on
 * Twitter, and followed @name."; then what was so already, and what was not done and why.
 */
export function sharedWords(shared: Shared, { onX = false } = {}): string {
  if (shared.signedOut)
    return onX
      ? "Copied the link. Twitter is signed out in Firefox's tabs outside containers, so nothing was done on Twitter: sign in to Twitter there."
      : "Copied the link. Twitter is signed out, so nothing else was done: sign in to like, retweet and follow.";
  const { like, repost, follow, name } = shared;

  const done = [like === "done" && "liked", repost === "done" && "retweeted"].filter(
    (clause): clause is string => !!clause,
  );
  const followed = follow === "done" ? `followed ${who(name)}` : null;
  let first: string;
  if (onX && done.length)
    // "Copied the link, liked and retweeted on Twitter, and followed @name."
    first = `Copied the link, ${joined(done)} on Twitter${followed ? `, and ${followed}` : ""}`;
  else first = joined(["Copied the link", ...done, ...(followed ? [followed] : [])]);
  const sentences = [`${first}.`];

  const already = [
    like === "already" && "liked",
    repost === "already" && "retweeted",
  ].filter((clause): clause is string => !!clause);
  if (already.length) sentences.push(`It was ${joined(already)} already.`);
  if (follow === "already") sentences.push(`You follow ${who(name)} already.`);

  for (const [outcome, what] of [
    [like, "Not liked"],
    [repost, "Not retweeted"],
    [follow, `${who(name)} not followed`],
  ] as const) {
    if (outcome === "missing" || outcome === "slow")
      sentences.push(`${capital(what)}: ${WHY[outcome]}.`);
  }
  return sentences.join(" ");
}

/**
 * What came of taking a share back: "Took back the like and the retweet.",
 * on Twitter "… on Twitter."; then what was not there, and what was not done and why.
 */
export function undoneWords(undone: Undone, { onX = false } = {}): string {
  if (undone.signedOut)
    return onX
      ? "Twitter is signed out in Firefox's tabs outside containers, so nothing was taken back on Twitter: sign in to Twitter there."
      : "Twitter is signed out, so nothing was taken back: sign in first.";
  const { like, repost } = undone;
  const sentences: string[] = [];

  const done = [
    like === "done" && "the like",
    repost === "done" && "the retweet",
  ].filter((clause): clause is string => !!clause);
  if (done.length)
    sentences.push(`Took back ${joined(done)}${onX ? " on Twitter" : ""}.`);

  const not = [
    like === "already" && "liked",
    repost === "already" && "retweeted",
  ].filter((clause): clause is string => !!clause);
  if (not.length === 2) sentences.push("It was neither liked nor retweeted.");
  else if (not.length) sentences.push(`It was not ${not[0]}.`);

  for (const [outcome, what] of [
    [like, "The like was not taken back"],
    [repost, "The retweet was not taken back"],
  ] as const) {
    if (outcome === "missing" || outcome === "slow")
      sentences.push(`${what}: ${WHY[outcome]}.`);
  }
  return sentences.join(" ");
}

/** Said on the page where "Search on Danbooru" could not tell which post was meant (#100). */
export const NO_POST_WORDS = "Could not tell which post this picture is from.";

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
