// What the owner reads of each answer of the app. The app's own `detail` is
// shown as it is; nothing here ever holds a value of a session.
import type { Checked, ListedSite, Outcome, Problem } from "./app";
import type { SiteResult } from "./send";
import type { PageRead } from "./session";
import type { Begun, LastSent, Missed, ToSend } from "./settings";
import type { Stores } from "./stores";
import { isAway } from "./to-send";

/** What stands between the extension and the app at `address`. */
export function problemWords(problem: Problem, address: string): string {
  switch (problem.kind) {
    case "unset":
      return "Not connected yet: give the app's address and token in the options.";
    case "noLeave":
      return `Firefox does not let the extension reach ${address} yet: click "Connect" on the options page, which asks for it.`;
    case "unreachable":
      return `Nothing answers at ${address}. Is Media Toolkit running there?`;
    case "slow":
      return `Media Toolkit at ${address} did not answer in time.`;
    case "token":
      return `The app did not take the token: ${problem.detail}`;
    case "notApp":
      return `What answers at ${address} is not Media Toolkit, or not one that takes sessions from this extension.`;
    case "protocol":
      return `The app speaks version ${problem.protocol} of the extension's contract, and this extension version 1: update the older of the two.`;
    case "garbled":
      return "The app's answer is not what this extension understands: update the older of the two.";
    case "failed":
      return problem.detail
        ? `The app answered ${problem.status}: ${problem.detail}`
        : `The app answered ${problem.status}.`;
  }
}

/** What came of sending a site, a sentence each. */
export function resultWords(result: SiteResult, address: string): string[] {
  const { site } = result;
  switch (result.kind) {
    case "sent":
      return [
        result.container
          ? `Sent ${count(result.cookies, "cookie")}, read from ${storeWords(result.container)}.`
          : `Sent ${count(result.cookies, "cookie")}.`,
        ...(result.missing.length
          ? [missingWords(site, result.missing, result.page, result.container)]
          : []),
        ...(result.check ? [checkWords(result.check, address)] : []),
      ];
    case "noCookies":
      return [`Not signed in to ${site} in this browser: nothing was sent.`];
    case "noLeave":
      return [
        `No leave to read ${site} yet: send it from the options page, which asks for it.`,
      ];
    case "unread":
      return [`The browser did not give the cookies of ${site}: ${result.detail}`];
    case "noPage": {
      const tab = `tab of ${site}${result.container ? ` in ${storeWords(result.container)}` : ""}`;
      const names = list(result.missing);
      return [
        result.read
          ? `The open ${tab} has no ${names}, which the app wants with the session: sign in there.`
          : `No open ${tab} to read ${names} from, which the app wants with the session: open one.`,
      ];
    }
    case "otherStore":
      return [
        `It would be read from ${storeWords(result.container)} now, and the app may have its session from elsewhere: see that this row reads it from the right place, then send it yourself.`,
      ];
    case "refused":
      return [`Refused: ${result.detail}`];
    case "problem":
      return [problemWords(result.problem, address)];
  }
}

/**
 * What the app still misses of the site's page, and what to do about it: the
 * page was read and has no such value (not signed in there), or it could not
 * be read for it, and why. A sending and a site's row say it in these words.
 */
export function missingWords(
  site: string,
  missing: readonly string[],
  read: PageRead | undefined,
  container: string | null | undefined,
): string {
  const tab = container ? `a tab of ${storeWords(container)}` : "a tab";
  const page = container
    ? `The page of ${site} in ${storeWords(container)}`
    : `The page of ${site}`;
  const again = `open ${site} in ${tab} and send again`;
  switch (read) {
    case "read":
      return `${page} has no ${list(missing)}: sign in there, then send again.`;
    case "failed":
      return `${page} could not be read for ${list(missing)}, as it did not load: ${again}.`;
    case "elsewhere":
      return `${page} could not be read for ${list(missing)}, as it led to another site: ${again}.`;
    case "slow":
      return `${page} could not be read for ${list(missing)}, as it did not load in time: ${again}.`;
    default:
      // Not asked of the page: the app wants a value the extension did not know of.
      return `Open ${site} in ${tab} and send again: the app also wants ${list(missing)} from its page.`;
  }
}

/**
 * What a site's row says the session the app keeps lacks of the page, or
 * nothing. The app's list says whether anything lacks, and what (#37). Where
 * the last sending of the site kept why, of that same session and those same
 * values, it is said in that sending's words (`missingWords`); else by the
 * app's names alone. An app that does not say it (one older than the field)
 * leaves it to what the last sending kept.
 */
export function lackingWords(
  listed: ListedSite,
  missed: Missed | undefined,
): string | null {
  // Kept of the session the app keeps now, not one it got from elsewhere since.
  const kept =
    missed && listed.saved !== null && missed.saved === listed.saved ? missed : null;
  const missing = listed.missing ?? kept?.missing ?? [];
  if (!missing.length) return null;
  if (kept && sameNames(kept.missing, missing))
    return missingWords(listed.site, missing, kept.page, kept.container);
  return keptLacksWords(listed.site, missing);
}

/** That the session the app keeps of a site lacks values of its page, by the app's word alone. */
function keptLacksWords(site: string, missing: readonly string[]): string {
  return `The session the app keeps of ${site} came without ${list(missing)} of its page: open ${site} in a tab, sign in there, then send again.`;
}

/** A cookie store, by its container's name: `the container "Work"`, or `no container`. */
export function storeWords(container: string | null): string {
  return container ? `the container "${container}"` : "no container";
}

/** A store as the choice of a site's row offers it. */
export function storeChoiceWords(container: string | null): string {
  return container ?? "No container";
}

/**
 * What a site's row says of the store it is read from: which container,
 * where it is one and is not chosen in the row, and a choice that is not
 * followed, with why. Nothing where the site is read from the default store
 * and nothing was chosen.
 */
export function storesWords(site: string, stores: Stores): string[] {
  const { read, passedOver, having } = stores;
  const said: string[] = [];
  if (read?.container && having.length < 2)
    said.push(`Read from ${storeWords(read.container)}.`);
  if (passedOver) {
    const chosen =
      passedOver.why === "gone"
        ? "Chosen to be read from a container that is gone"
        : `Chosen to be read from ${storeWords(passedOver.container)}, which has no cookie of ${site} any more`;
    said.push(
      read
        ? `${chosen}: read from ${storeWords(read.container)} instead.`
        : `${chosen}.`,
    );
  }
  return said;
}

/** What came of having the app check a site's session, or why it was not checked. */
export function checkWords(check: Outcome<Checked>, address: string): string {
  switch (check.kind) {
    case "ok":
      return answerWords(check.value);
    case "refused":
      return `Not checked: ${check.detail}`;
    default:
      return `Not checked: ${problemWords(check, address)}`;
  }
}

/**
 * What the site said of who is signed in with the session the app keeps, and,
 * for an answer kept beside its site, when it was asked. The result of a
 * sending and a site's row say an answer in these same words.
 */
export function answerWords({ signedIn, as, detail }: Checked, asked?: string): string {
  const at = asked ? `, asked ${asked}` : "";
  if (signedIn === true) return `${as ? `Signed in as ${as}` : "Signed in"}${at}.`;
  if (signedIn === false) {
    return detail
      ? `Not signed in${at}: ${detail}`
      : `Not signed in with this session${at}.`;
  }
  return `Could not tell who is signed in${at}${detail ? `: ${detail}` : "."}`;
}

/**
 * The sites whose kept answer is the same, as the popup says it, a line for
 * each answer: not signed in, could not tell, or signed in. What the popup
 * says is what was kept of the last check, which it does not ask again.
 */
export function keptAnswersWords(
  signedIn: boolean | null,
  sites: readonly string[],
): string {
  const of = `with the app's session, when last checked: ${list(sites)}.`;
  if (signedIn === true) return `Signed in ${of}`;
  if (signedIn === false) return `Not signed in ${of}`;
  return `Could not tell who is signed in ${of}`;
}

/**
 * A sending that began and was never through, the sites it was to send, and
 * which of them the app took before it was cut off, where the app could be
 * asked (`taken`); where it could not, or a page holds the sending as it was
 * written down, the sites alone.
 */
export function unfinishedWords({
  at,
  sites,
  taken,
}: Begun & { taken?: readonly string[] | null }): string {
  const began = `The last sending did not finish: it began ${when(at / 1000)}`;
  if (!sites.length) return `${began}, with no site.`;
  const all = `${began}, with ${list(sites)}`;
  if (!taken) return `${all}.`;
  const one = sites.length === 1;
  const left = sites.filter((site) => !taken.includes(site));
  if (!left.length) return `${all}, and the app took ${one ? "it" : "each of them"}.`;
  if (left.length === sites.length)
    return `${all}, and the app ${one ? "did not take it" : "took none of them"}.`;
  return `${all}. The app took ${list(sites.filter((site) => taken.includes(site)))}, and not ${list(left)}.`;
}

/**
 * What a site's row says of a session that changed and that the app has not
 * taken yet: that it is sent once it has rested, or why the last try did not
 * send it, and what has it go.
 */
export function waitingWords(entry: ToSend, address: string): string {
  const { since, changes, held } = entry;
  if (changes || !held)
    return `Its session changed ${when((changes?.last ?? since) / 1000)}: it is sent by itself about a minute after its last change.`;
  const { why } = held;
  const goes = isAway(why)
    ? "It is tried again about every 15 minutes, and when the popup or this page is opened."
    : why.kind === "problem" || why.kind === "refused"
      ? "It is tried again when it changes, when the popup or this page is opened, or when you send it."
      : "It is tried again when it changes, or when you send it.";
  return [
    `Its session changed ${when(since / 1000)} and waits to be sent.`,
    ...resultWords(why, address),
    goes,
  ].join(" ");
}

/** The last sending, as the popup says it: a click's by how many sites went, one by itself by which. */
export function lastSentWords({ at, results, byItself }: LastSent): string {
  const sent = when(at / 1000);
  return byItself
    ? `Last sent by itself ${sent}: ${list(results.map(({ site }) => site))}.`
    : `Last sent ${sent}: ${summary(results)}.`;
}

/** How many sites of a sending went through, as the popup says it. */
export function summary(results: readonly SiteResult[]): string {
  const sent = results.filter((result) => result.kind === "sent").length;
  return results.length
    ? `${sent} of ${count(results.length, "site")} sent`
    : "no site to send";
}

/** A moment the app or the extension gave, in seconds, as the browser writes dates. */
export function when(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString();
}

export function count(n: number, thing: string): string {
  return `${n} ${thing}${n === 1 ? "" : "s"}`;
}

function list(names: readonly string[]): string {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** Whether two lists name the same values, in any order. */
function sameNames(one: readonly string[], other: readonly string[]): boolean {
  return one.length === other.length && one.every((name) => other.includes(name));
}
