// What the tool does in the background script: ask the app, read the sites'
// sessions and send them. The options page and the popup ask for it through
// `messages.ts`, so that a session is read and sent in one place, never passes
// through a page, and a sending goes on when the popup closes.
import { browser } from "wxt/browser";
import { keptAwake } from "@/background/awake";
import { mayReach } from "./address";
import {
  type Checked,
  type Connection,
  checkSession,
  hello,
  type ListedSite,
  listSites,
  type Outcome,
  type Problem,
  putSession,
} from "./app";
import { type PageRead, readSession, storesOf } from "./session";
import * as settings from "./settings";
import { originsFor } from "./sites";
import type { Stores } from "./stores";
import { isWaiting, notTaken, noteWanted, problemOfEach, taken } from "./to-send";

/** What came of asking the app something: the answer, or what stood in the way. */
export type Reached<T> = { address: string } & (
  | { kind: "done"; value: T }
  | { kind: "problem"; problem: Problem }
);

/**
 * A site the app lists, whether the extension may read it, and, where it may,
 * which cookie stores have cookies of the site and which one it is read from.
 */
export type SiteStanding = ListedSite & { leave: boolean; stores: Stores | null };

/** What came of sending one site. It holds nothing of the session. */
export type SiteResult = { site: string } & (
  | {
      kind: "sent";
      /** How many cookies the app kept. */
      cookies: number;
      /** What the app wanted of the page's storage and did not get. */
      missing: string[];
      /** How the site's page was read for them. */
      page: PageRead;
      /** When the app got the session, as it says it (`saved`): which session this is about. */
      saved: number | null;
      /** The container the session was read from; null for the default store. */
      container: string | null;
      /** What the site said of who is signed in, where the app could ask. */
      check: Outcome<Checked> | null;
    }
  /** No cookie of the site: not signed in to it in this browser. Nothing was sent. */
  | { kind: "noCookies" }
  /** The extension may not read the site yet. Nothing was read. */
  | { kind: "noLeave" }
  /** The browser would not give the site's cookies. */
  | { kind: "unread"; detail: string }
  /**
   * Sent by itself, it would have lacked these values of the page, which no
   * open tab of the site gave: nothing was sent, as the app would have it in
   * place of an older session that has them.
   */
  | {
      kind: "noPage";
      missing: string[];
      /** Whether an open tab of the site was read, and had no such value. */
      read: boolean;
      /** The container the site is read from; null for the default store. */
      container: string | null;
    }
  /**
   * Sent by itself, it would have been read from another store than the
   * session the app keeps, as far as is known, and nobody chose that store:
   * nothing was sent, as a visit without signing in leaves cookies too.
   */
  | {
      kind: "otherStore";
      /** The container the site is read from now; null for the default store. */
      container: string | null;
    }
  /** The app said no, and why. */
  | { kind: "refused"; detail: string }
  | { kind: "problem"; problem: Problem }
);

/** Whether the app is there and takes the token. */
export async function status(): Promise<Reached<null>> {
  const reached = await reach();
  return reached.kind === "done" ? { ...reached, value: null } : reached;
}

/** The sites the app lists, each with whether the extension may read it. */
export async function sites(): Promise<Reached<SiteStanding[]>> {
  const reached = await reach();
  if (reached.kind !== "done") return reached;
  const listed = await listAndForget(reached.value);
  if (listed.kind !== "ok")
    return { ...reached, kind: "problem", problem: problemOf(listed) };
  const chosen = await settings.chosenStores.getValue();
  const value = await Promise.all(
    listed.value.map(async (site) => {
      const leave = await mayRead(site.site);
      return {
        ...site,
        leave,
        stores: leave ? await storesOrNone(site.site, chosen) : null,
      };
    }),
  );
  return { ...reached, value };
}

// The sendings and checks keep the background script awake until they are
// through: Firefox stops an idle event page whatever a `fetch` waits for (#7).
export { AWAKE_EVERY } from "@/background/awake";

/** The sendings under way in this background script, by when each began. */
const underWay = new Set<number>();
/** When the last sending that this background script wrote down began. */
let latestBegun = 0;

/**
 * Send the sessions of the sites named, or of every wanted site, one request
 * each, and keep what came of it. A site the app does not list is sent as one
 * it wants nothing of the page's storage of. The background script is kept
 * awake until it is through.
 */
export async function send(names?: readonly string[]): Promise<Reached<SiteResult[]>> {
  let at = Date.now();
  while (underWay.has(at)) at++;
  underWay.add(at);
  try {
    return await keptAwake(() => sendAll(at, names));
  } finally {
    underWay.delete(at);
  }
}

/**
 * A sending that began and was never through, and how far it got: which of
 * its sites the app took before it was cut off, as the app's list says it.
 */
export type Unfinished = settings.Begun & {
  /**
   * Its sites the app lists with a session it got since the sending began
   * (`saved`, in seconds, from `at` on, in ms). Null where the app could not
   * be asked.
   */
  taken: string[] | null;
};

/**
 * The last sending that began and was never through, where it is not under
 * way: the browser quit or crashed in the middle. None where it went through.
 * The app is asked how far it got: its list says when it got each site's
 * session, which needs nothing written as each site is sent, and holds also
 * where the writing was what was cut off.
 */
export async function unfinished(): Promise<Unfinished | null> {
  const begun = await settings.begun.getValue();
  if (!begun || underWay.has(begun.at)) return null;
  return { ...begun, taken: await takenOf(begun) };
}

/** The sites of a sending that the app took since it began; null where it could not be asked. */
async function takenOf(begun: settings.Begun): Promise<string[] | null> {
  if (!begun.sites.length) return [];
  const reached = await reach();
  if (reached.kind !== "done") return null;
  const listed = await listAndForget(reached.value);
  if (listed.kind !== "ok") return null;
  return begun.sites.filter((name) => {
    const saved = listed.value.find((site) => site.site === name)?.saved ?? null;
    return saved !== null && saved * 1000 >= begun.at;
  });
}

async function sendAll(
  at: number,
  names: readonly string[] | undefined,
): Promise<Reached<SiteResult[]>> {
  const reached = await reach();
  if (reached.kind !== "done") return reached;
  const connection = reached.value;
  const listed = await listAndForget(connection);
  if (listed.kind !== "ok")
    return { ...reached, kind: "problem", problem: problemOf(listed) };

  const chosen = names
    ? names.map(
        (name) => listed.value.find((site) => site.site === name) ?? unlisted(name),
      )
    : listed.value.filter((site) => site.wanted);

  // Written down before anything is sent, so that a sending that is cut off
  // is said as that, and never as nothing.
  latestBegun = at;
  await settings.begun.setValue({ at, sites: chosen.map((site) => site.site) });

  const stores = await settings.chosenStores.getValue();
  const results: SiteResult[] = [];
  for (const site of chosen)
    results.push(
      await inTurn(site.site, () => sendOne(connection, site, stores[site.site])),
    );
  await keepResults(results);
  // A sending that began since is under way, and stays written down.
  if (latestBegun === at) await settings.begun.setValue(null);
  return { ...reached, value: results };
}

/**
 * Send the sites named, which wait for it (`to-send.ts`), without a click: as
 * a click sends them, but that no tab is opened for a value of a site's page,
 * nothing is checked, and it is not written down as begun, as a site that is
 * cut off is on the list still. A site that the app does not want any more,
 * or that a click has sent meanwhile, is passed over. What came of it is kept
 * where the app took a session, and on the list where it did not.
 */
export function sendByItself(names: readonly string[]): Promise<void> {
  return keptAwake(async () => {
    const triedAt = Date.now();
    const reached = await reach();
    if (reached.kind !== "done")
      return await notTaken(problemOfEach(names, reached.problem), triedAt);
    const listed = await listAndForget(reached.value);
    if (listed.kind !== "ok")
      return await notTaken(problemOfEach(names, problemOf(listed)), triedAt);
    const stores = await settings.chosenStores.getValue();
    const results: SiteResult[] = [];
    for (const site of listed.value) {
      if (!site.wanted || !names.includes(site.site)) continue;
      const result = await inTurn(site.site, async () =>
        (await isWaiting(site.site))
          ? await sendOne(reached.value, site, stores[site.site], { byItself: true })
          : null,
      );
      if (result?.kind === "sent") results.push(result);
    }
    if (results.length) await keepResults(results, { byItself: true });
    return undefined;
  });
}

/** Have the app list its sites, for the names of those it wants, which the listing keeps. */
export function askWanted(): Promise<void> {
  return keptAwake(async () => {
    const reached = await reach();
    if (reached.kind === "done") await listAndForget(reached.value);
  });
}

/** What each site is being sent by, a click or by itself, for the next one to wait for. */
const turns = new Map<string, Promise<unknown>>();

/** Do `work` once no other sending of the site is under way: they go one after the other. */
async function inTurn<T>(site: string, work: () => Promise<T>): Promise<T> {
  const before = turns.get(site);
  const own = before ? before.catch(() => undefined).then(work) : work();
  turns.set(site, own);
  try {
    return await own;
  } finally {
    if (turns.get(site) === own) turns.delete(site);
  }
}

/** Keep what came of a sending: the last one, and by site its answer and what it missed. */
async function keepResults(
  results: SiteResult[],
  { byItself = false }: { byItself?: boolean } = {},
): Promise<void> {
  const sent = Date.now();
  await settings.lastSent.setValue({
    at: sent,
    results,
    ...(byItself ? { byItself } : {}),
  });
  await keepBySite(settings.answers, (kept) => {
    // An answer is about the session it was asked of: one the app no longer
    // keeps takes its answer along, and the new one's check, if any, comes in.
    for (const result of results) {
      if (result.kind !== "sent") continue;
      delete kept[result.site];
      if (result.check?.kind === "ok")
        kept[result.site] = { ...result.check.value, at: sent };
    }
  });
  await keepBySite(settings.missed, (kept) => {
    // What the session the app now keeps lacks of the page, as an answer is
    // kept: a site sent again with nothing missing loses it.
    for (const result of results) {
      if (result.kind !== "sent") continue;
      delete kept[result.site];
      if (result.missing.length) {
        const { missing, page, container, saved } = result;
        kept[result.site] = { missing, page, container, saved };
      }
    }
  });
}

/**
 * Have the app ask a site who is signed in with the session it keeps, and
 * keep the answer beside the site. Nothing of the browser is read or sent.
 * Where nothing was checked (the app cannot ask the site, has no session of
 * it, or could not be reached), what was kept stays as it was, unless the app
 * refused and its list then says it keeps no session of the site any more.
 * The background script is kept awake until the app has answered: a site may
 * take its time.
 */
export function check(site: string): Promise<Reached<Outcome<settings.Answer>>> {
  return keptAwake(async () => {
    const reached = await reach();
    if (reached.kind !== "done") return reached;
    const checked = await checkSession(reached.value, site);
    if (checked.kind !== "ok") {
      // Whether the app refused for want of a session is its list's to say,
      // not the words of its refusal.
      if (checked.kind === "refused") await listAndForget(reached.value);
      return { ...reached, value: checked };
    }
    const answer = { ...checked.value, at: Date.now() };
    await keepBySite(settings.answers, (kept) => {
      kept[site] = answer;
    });
    return { ...reached, value: { kind: "ok", value: answer } };
  });
}

/**
 * The sites the app lists. An answer is about the session it was asked of: a
 * site the app lists without a session (`saved` is null) loses its answer,
 * where that was asked before the list was. One asked since is about a
 * session the list may not know of yet.
 */
async function listAndForget(connection: Connection): Promise<Outcome<ListedSite[]>> {
  const asked = Date.now();
  const listed = await listSites(connection);
  if (listed.kind !== "ok") return listed;
  const gone = new Set(
    listed.value.filter((site) => site.saved === null).map((site) => site.site),
  );
  await keepBySite(settings.answers, (kept) => {
    for (const [site, answer] of Object.entries(kept))
      if (gone.has(site) && answer.at <= asked) delete kept[site];
  });
  if (await settings.sendOnChange.getValue()) await noteWanted(listed.value);
  return listed;
}

/** What is kept by site: each site's answer, and what each site missed. */
type BySite<T> = {
  getValue(): Promise<Record<string, T>>;
  setValue(value: Record<string, T>): Promise<void>;
};

/** The writes to what is kept by site, one after the other, so that none is lost. */
let keeping: Promise<void> = Promise.resolve();

/** Change what is kept by site. Where the change changed nothing, nothing is written. */
function keepBySite<T>(item: BySite<T>, change: (kept: Record<string, T>) => void) {
  // A write that failed holds up none after it.
  keeping = keeping
    .catch(() => undefined)
    .then(async () => {
      const before = await item.getValue();
      const kept = { ...before };
      change(kept);
      if (!sameEntries(before, kept)) await item.setValue(kept);
    });
  return keeping;
}

/** Whether two records hold the same values under the same keys. */
function sameEntries<T>(one: Record<string, T>, other: Record<string, T>): boolean {
  const keys = Object.keys(one);
  return (
    keys.length === Object.keys(other).length &&
    keys.every((key) => Object.hasOwn(other, key) && other[key] === one[key])
  );
}

/**
 * Send one site, and tell the list of those that wait (`to-send.ts`) what
 * came of it. By itself, no tab is opened, nothing is checked, and it is read
 * from no other store than before (`otherStore`).
 */
async function sendOne(
  connection: Connection,
  listed: ListedSite,
  store: string | undefined,
  { byItself = false }: { byItself?: boolean } = {},
): Promise<SiteResult> {
  const triedAt = Date.now();
  const result = await sendSession(connection, listed, store, byItself);
  if (result.kind !== "sent") {
    await notTaken([result], triedAt);
    return result;
  }
  // Asked once the list knows: the site may take its time to answer.
  const check =
    listed.checks && !byItself ? await checkSession(connection, listed.site) : null;
  return { ...result, check };
}

/** Read a site's session and hand it to the app, unchecked. */
async function sendSession(
  connection: Connection,
  listed: ListedSite,
  store: string | undefined,
  byItself: boolean,
): Promise<SiteResult> {
  const { site } = listed;
  if (!(await mayRead(site))) return { site, kind: "noLeave" };

  let session: Awaited<ReturnType<typeof readSession>>;
  try {
    session = await readSession(site, listed.storage, store, { ownTab: !byItself });
  } catch (error) {
    return {
      site,
      kind: "unread",
      detail: error instanceof Error ? error.message : String(error),
    };
  }
  const from = session.store;
  if (!from || !session.cookies.length) return { site, kind: "noCookies" };
  const { container } = from;
  if (byItself && from.id !== store) {
    const before = (await settings.sentFrom.getValue())[site];
    // Never sent since this is kept: sure where there is nothing to mix up.
    const sure = before ? before === from.id : session.alone && !store;
    if (!sure) return { site, kind: "otherStore", container };
  }
  const missing = listed.storage.filter((name) => !(name in session.storage));
  if (byItself && missing.length)
    return { site, kind: "noPage", missing, read: session.page === "read", container };

  const kept = await putSession(connection, site, {
    userAgent: navigator.userAgent,
    cookies: session.cookies,
    storage: session.storage,
  });
  if (kept.kind === "refused") return { site, kind: "refused", detail: kept.detail };
  if (kept.kind !== "ok") return { site, kind: "problem", problem: kept };
  await taken(site, session.readAt);
  await keepBySite(settings.sentFrom, (kept) => {
    kept[site] = from.id;
  });

  return {
    site,
    kind: "sent",
    cookies: kept.value.cookies,
    missing: kept.value.missing,
    page: session.page,
    saved: kept.value.saved,
    container,
    check: null,
  };
}

/**
 * The address and the token, once the app has said that both are right. An
 * address that Firefox does not let the extension call is not asked: without
 * that leave, the browser would say of an app that is there that nothing
 * answers.
 */
async function reach(): Promise<Reached<Connection>> {
  const address = await settings.address.getValue();
  const connection = await settings.connection();
  if (!connection) return { address, kind: "problem", problem: { kind: "unset" } };
  if (!(await mayReach(address)))
    return { address, kind: "problem", problem: { kind: "noLeave" } };
  const greeted = await hello(connection);
  return greeted.kind === "ok"
    ? { address, kind: "done", value: connection }
    : { address, kind: "problem", problem: problemOf(greeted) };
}

/** Which stores have cookies of the site; none where the browser would not say. */
async function storesOrNone(
  site: string,
  chosen: Record<string, string>,
): Promise<Stores | null> {
  try {
    return await storesOf(site, chosen[site]);
  } catch {
    return null;
  }
}

/** Whether the extension may read the site and the hosts below it. */
async function mayRead(site: string): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins: originsFor(site) });
  } catch {
    // A name no match pattern can be made of.
    return false;
  }
}

function unlisted(site: string): ListedSite {
  return {
    site,
    wanted: false,
    saved: null,
    storage: [],
    missing: null,
    checks: false,
  };
}

/** A question that is no request for a site's session has no refusal of its own. */
function problemOf(outcome: Exclude<Outcome<unknown>, { kind: "ok" }>): Problem {
  return outcome.kind === "refused"
    ? { kind: "failed", status: outcome.status, detail: outcome.detail }
    : outcome;
}
