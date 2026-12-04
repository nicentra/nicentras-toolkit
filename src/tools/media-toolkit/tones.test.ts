import { expect, it } from "vitest";
import type { Tone } from "@/ui/standing";
import type { Checked } from "./app";
import type { SiteResult } from "./send";
import { resultTone } from "./tones";

const site = "onlyfans.com";

function sent(
  check: Extract<SiteResult, { kind: "sent" }>["check"],
  missing: string[] = [],
): SiteResult {
  return { site, kind: "sent", cookies: 9, missing, pageRead: false, check };
}

function checked(value: Checked) {
  return { kind: "ok" as const, value };
}

// A session the site does not take must never read as one that worked.
it.each<[string, Tone, SiteResult]>([
  [
    "signed in",
    "ok",
    sent(checked({ signedIn: true, as: "the account of the test", detail: null })),
  ],
  [
    "signed in, though a value of the page is missing",
    "ok",
    sent(checked({ signedIn: true, as: null, detail: null }), ["bcTokenSha"]),
  ],
  [
    "not signed in",
    "danger",
    sent(checked({ signedIn: false, as: null, detail: "The session has run out." })),
  ],
  [
    "whose check could not tell",
    "warn",
    sent(checked({ signedIn: null, as: null, detail: "No answer in time." })),
  ],
  [
    "whose check the app refused",
    "warn",
    sent({ kind: "refused", status: 409, detail: "No session." }),
  ],
  ["whose check nothing answered", "warn", sent({ kind: "unreachable" })],
  ["sent without a check, missing a value", "warn", sent(null, ["bcTokenSha"])],
  ["sent without a check", "quiet", sent(null)],
  ["without leave to read it", "warn", { site, kind: "noLeave" }],
  ["not signed in to in the browser", "danger", { site, kind: "noCookies" }],
  ["the browser did not give", "danger", { site, kind: "unread", detail: "No store." }],
  ["the app refused", "danger", { site, kind: "refused", detail: "Not a site." }],
  [
    "that met a problem",
    "danger",
    { site, kind: "problem", problem: { kind: "slow" } },
  ],
])("shows a site %s in the tone %s", (_, tone, result) => {
  expect(resultTone(result)).toBe(tone);
});
