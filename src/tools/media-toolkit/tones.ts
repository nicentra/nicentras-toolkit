// How each answer of the app is shown, beside what `words.ts` says of it: in
// the app's status colours, with the icon of the tone.
import type { Tone } from "@/ui/standing";
import type { Problem } from "./app";
import type { SiteResult } from "./send";

/** What stands between the extension and the app, as a tone. */
export function problemTone(problem: Problem): Tone {
  switch (problem.kind) {
    case "unset":
      // Not connected yet: nothing has gone wrong.
      return "quiet";
    case "unreachable":
    case "slow":
    case "protocol":
    case "garbled":
      // The app is not running, or one of the two is to be updated.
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
      if (check?.kind === "ok") {
        if (check.value.signedIn === true) return "ok";
        if (check.value.signedIn === false) return "danger";
        return "warn";
      }
      if (check || result.missing.length) return "warn";
      return "quiet";
    }
    case "noLeave":
      return "warn";
    case "noCookies":
    case "unread":
    case "refused":
    case "problem":
      return "danger";
  }
}
