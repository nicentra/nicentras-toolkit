// How each answer of the app is shown, beside what `words.ts` says of it: in
// the app's status colours, with the icon of the tone.
import type { Tone } from "@/ui/standing";
import type { Checked, Outcome, Problem } from "./app";
import type { SiteResult } from "./send";
import type { ToSend } from "./settings";

/** What stands between the extension and the app, as a tone. */
export function problemTone(problem: Problem): Tone {
  switch (problem.kind) {
    case "unset":
      // Not connected yet: nothing has gone wrong.
      return "quiet";
    case "noLeave":
    case "unreachable":
    case "slow":
    case "protocol":
    case "garbled":
      // Leave is to be given, the app is not running, or one of the two is to be
      // updated.
      return "warn";
    case "token":
    case "notApp":
    case "failed":
      return "danger";
  }
}

/**
 * What came of sending a site, as a tone: signed in is well; not signed in,
 * refused or not read is wrong; sent where the site could not tell who is
 * signed in, or where the app still misses a value of the page, is to be seen
 * to; sent without a check says nothing either way.
 */
export function resultTone(result: SiteResult): Tone {
  switch (result.kind) {
    case "sent": {
      const { check } = result;
      if (check?.kind === "ok") return answerTone(check.value);
      if (check || result.missing.length) return "warn";
      return "quiet";
    }
    case "noLeave":
    case "noPage":
    case "otherStore":
      return "warn";
    case "noCookies":
    case "unread":
    case "refused":
    case "problem":
      return "danger";
  }
}

/**
 * A site that waits to be sent by itself, as a tone: quiet while it rests, as
 * it goes by itself then; to be seen to where the last try came to nothing,
 * whatever it was, as the app has an older session until then.
 */
export function waitingTone({ changes }: ToSend): Tone {
  return changes ? "quiet" : "warn";
}

/**
 * What the site said of who is signed in, as a tone, wherever it is shown:
 * signed in is well, not signed in is wrong, and an answer that could not
 * tell is to be seen to.
 */
export function answerTone({ signedIn }: Pick<Checked, "signedIn">): Tone {
  if (signedIn === true) return "ok";
  if (signedIn === false) return "danger";
  return "warn";
}

/**
 * The popup's line of the sites whose kept answer is the same, as a tone: not
 * signed in and could not tell as `answerTone` shows them; signed in, which
 * the popup says only where every answer is that, quiet, as there is nothing
 * to see to.
 */
export function keptAnswersTone(signedIn: boolean | null): Tone {
  return signedIn === true ? "quiet" : answerTone({ signedIn });
}

/**
 * What came of a check asked for by a click, as a tone: the answer's own, or,
 * where nothing was checked, a refusal of the app's (no session of the site,
 * or a site it cannot ask) to be seen to, and a problem as problems are.
 */
export function checkTone(check: Outcome<Checked>): Tone {
  switch (check.kind) {
    case "ok":
      return answerTone(check.value);
    case "refused":
      return "warn";
    default:
      return problemTone(check);
  }
}
