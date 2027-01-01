// How long a tool's toast in a site's page stays. What it looks like and
// says is the tool's.

/** How long what went through is shown, in ms: a sentence, or two. */
const WENT = 6_000;
/** How long what did not is shown at least, and for each character of it. */
const FAILED = 8_000;
const PER_CHARACTER = 70;

/**
 * How long a toast's words stay, in ms: where something was not done
 * (`failed`), for as long as the sentences that say what and why take to read.
 */
export const stayOf = (words: string, failed: boolean): number =>
  failed ? Math.max(FAILED, PER_CHARACTER * words.length) : WENT;
