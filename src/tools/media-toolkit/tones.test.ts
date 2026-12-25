import { expect, it } from "vitest";
import type { Tone } from "@/ui/standing";
import type { Checked, Outcome } from "./app";
import type { SiteResult } from "./send";
import { checkTone, keptAnswersTone, resultTone } from "./tones";

const site = "onlyfans.com";

function sent(
  check: Extract<SiteResult, { kind: "sent" }>["check"],
  missing: string[] = [],
): SiteResult {
  return {
    site,
    kind: "sent",
    cookies: 9,
    missing,
    page: "read",
    saved: 1796378400,
    container: null,
    check,
  };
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
  [
    "a value of whose page is missing",
    "warn",
    { site, kind: "noPage", missing: ["bcTokenSha"], read: false, container: null },
  ],
  [
    "that would come from another container than before",
    "warn",
    { site, kind: "otherStore", container: null },
  ],
  ["the app refused", "danger", { site, kind: "refused", detail: "Not a site." }],
  [
    "that met a problem",
    "danger",
    { site, kind: "problem", problem: { kind: "slow" } },
  ],
])("shows a site %s in the tone %s", (_, tone, result) => {
  expect(resultTone(result)).toBe(tone);
});

// A check asked for by a click: the answer in the tone it has in a sending,
// and nothing checked never in the tone of an answer that worked.
it.each<[string, Tone, Outcome<Checked>]>([
  [
    "signed in",
    "ok",
    checked({ signedIn: true, as: "the account of the test", detail: null }),
  ],
  ["not signed in", "danger", checked({ signedIn: false, as: null, detail: null })],
  ["that could not tell", "warn", checked({ signedIn: null, as: null, detail: null })],
  ["the app refused", "warn", { kind: "refused", status: 409, detail: "No session." }],
  ["nothing answered", "warn", { kind: "unreachable" }],
  ["the app did not take the token", "danger", { kind: "token", detail: "Not it." }],
])("shows a check %s in the tone %s", (_, tone, check) => {
  expect(checkTone(check)).toBe(tone);
});

// The popup's lines of the kept answers: those to see to in the tone they
// have on the options page, and every site signed in as nothing to see to.
it.each<[string, Tone, boolean | null]>([
  ["not signed in", "danger", false],
  ["that could not tell", "warn", null],
  ["signed in", "quiet", true],
])("shows in the popup the sites %s in the tone %s", (_, tone, signedIn) => {
  expect(keptAnswersTone(signedIn)).toBe(tone);
});
