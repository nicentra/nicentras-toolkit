// The sites that wait to be sent by themselves (#4): each one whose session
// changed and whose new one the app has not taken yet, when it is to be tried,
// and why the last try came to nothing. `auto-send.ts` puts a site on the
// list, and what comes of a sending, a click's or one by itself, takes it off
// or says why it stays (`send.ts`).
//
// The list is kept in the browser's storage, so that it outlasts the
// background script, which Firefox stops, and Firefox itself. The alarm that
// wakes the script for the next try follows it: it is there only while a site
// waits for one.
import { browser } from "wxt/browser";
import type { ListedSite, Problem } from "./app";
import * as settings from "./settings";
import type { NotSent, ToSend } from "./settings";

/** How long a site rests after its last change before it is sent, in ms. */
export const REST = 60_000;
/** How long after its first change it is sent at the latest, in ms, however often it changes. */
export const LIMIT = 5 * 60_000;
/** How long after a try that did not find the app it is tried again, in ms. */
export const RETRY = 15 * 60_000;

/** The alarm of the next try. */
export const ALARM = "mediaToolkit.toSend";

type List = Record<string, ToSend>;

/**
 * When a site is to be tried, in ms; null where it waits for something else
 * than time: its next change, a page of the extension opened, a click.
 */
export function dueAt({ changes, held }: ToSend): number | null {
  if (changes) return Math.min(changes.last + REST, changes.first + LIMIT);
  return held && isAway(held.why) ? held.at + RETRY : null;
}

/** Whether the app was not there: nothing answered, or not in time. */
export function isAway(why: NotSent): boolean {
  return (
    why.kind === "problem" &&
    (why.problem.kind === "unreachable" || why.problem.kind === "slow")
  );
}

/** The sites to be tried by now. */
export const dueBy = (list: List, now: number): string[] =>
  Object.keys(list).filter((site) => {
    const at = list[site] && dueAt(list[site]);
    return typeof at === "number" && at <= now;
  });

/**
 * The sites that the app, and nothing of the site's own, kept from being
 * sent: it was not there, or did not take the token or the contract. They go
 * along with any site it takes. `refused` has those whose session it refused
 * as well, which go again when a page of the extension is opened.
 */
export const heldByApp = (list: List, { refused = false } = {}): string[] =>
  Object.keys(list).filter((site) => {
    const entry = list[site];
    if (!entry?.held || entry.changes) return false;
    const { kind } = entry.held.why;
    return kind === "problem" || (refused && kind === "refused");
  });

/** What is done with the list, one after the other, so that no change to it is lost. */
let line: Promise<unknown> = Promise.resolve();

/** Do `work` once all that was asked of the list before it is done. */
export function inLine<T>(work: () => Promise<T>): Promise<T> {
  // What failed holds up nothing after it.
  const done = line.catch(() => undefined).then(work);
  line = done;
  return done;
}

/** The list as it is once all that was asked of it before is done. */
export const listNow = (): Promise<List> => inLine(() => settings.toSend.getValue());

/** Change the list, and set the alarm by it. In line only. */
async function keep(change: (list: List) => void): Promise<void> {
  const before = await settings.toSend.getValue();
  const list = { ...before };
  change(list);
  const sites = Object.keys(list);
  if (
    sites.length !== Object.keys(before).length ||
    sites.some((site) => list[site] !== before[site])
  )
    await settings.toSend.setValue(list);
  await setAlarm(list);
}

/** Set the alarm for the next try, no sooner than `soonest`, or take it away where there is none. */
async function setAlarm(list: List, soonest = 0): Promise<void> {
  const next = Object.values(list)
    .map(dueAt)
    .filter((at) => at !== null);
  if (next.length)
    await browser.alarms.create(ALARM, { when: Math.max(Math.min(...next), soonest) });
  else await browser.alarms.clear(ALARM);
}

/** Set the alarm by the list as it is. */
export const setNextTry = (): Promise<void> => inLine(() => keep(() => undefined));

/**
 * Write down that each site's session changed, and when. In line only: it is
 * the last step of finding out which site a change is of.
 */
export function noteChanges(changed: ReadonlyMap<string, number>): Promise<void> {
  return keep((list) => {
    for (const [site, at] of changed) {
      const entry = list[site];
      list[site] = {
        since: entry?.since ?? at,
        changes: { first: entry?.changes?.first ?? at, last: at },
        held: entry?.held ?? null,
      };
    }
  });
}

/** Whether the site still waits. */
export const isWaiting = async (site: string): Promise<boolean> =>
  Object.hasOwn(await listNow(), site);

/**
 * The app took a session of the site whose cookies were read from `readAt`
 * on: the site is off the list, unless it changed since then, as that may not
 * be in the session.
 */
export function taken(site: string, readAt: number): Promise<void> {
  return inLine(() =>
    keep((list) => {
      const entry = list[site];
      if (!entry) return;
      const later = laterChanges(entry, readAt);
      if (later) list[site] = { since: later.first, changes: later, held: null };
      else delete list[site];
    }),
  );
}

/**
 * A try that began at `triedAt` came to nothing for each site of `why`: one
 * that waits says so, and waits on. One that does not wait is not put on the
 * list by it.
 */
export function notTaken(why: readonly NotSent[], triedAt: number): Promise<void> {
  const at = Date.now();
  return inLine(() =>
    keep((list) => {
      for (const held of why) {
        const entry = list[held.site];
        if (entry)
          list[held.site] = {
            since: entry.since,
            changes: laterChanges(entry, triedAt),
            held: { at, why: held },
          };
      }
    }),
  );
}

/** The app as a whole stood in the way of these sites. */
export const problemOfEach = (sites: readonly string[], problem: Problem): NotSent[] =>
  sites.map((site) => ({ site, kind: "problem", problem }));

/** The changes of a site from `from` on, as far as they are known: when the last one came. */
function laterChanges({ changes }: ToSend, from: number): ToSend["changes"] {
  return changes && changes.last >= from
    ? { first: Math.max(changes.first, from), last: changes.last }
    : null;
}

/**
 * Keep the names of the sites the app wants, as it has just listed them. One
 * it wants no more is off the list: it is not sent with the others either.
 */
export function noteWanted(listed: readonly ListedSite[]): Promise<void> {
  const names = listed.filter((site) => site.wanted).map((site) => site.site);
  return inLine(async () => {
    const known = await settings.wantedSites.getValue();
    if (known?.length !== names.length || known.some((name, at) => name !== names[at]))
      await settings.wantedSites.setValue(names);
    await keep((list) => {
      for (const site of Object.keys(list))
        if (!names.includes(site)) delete list[site];
    });
  });
}

/**
 * Take the list up as the background script starts. Firefox keeps no alarm
 * over its own restart, nor over the extension's: the first time since, every
 * site that waits for a time begins its rest anew, as the browser is still
 * finding its tabs and cookies again. After any other start, an alarm that is
 * missing (the script was cut off before it was set) is set again. In line
 * only.
 */
export async function takeUp(): Promise<void> {
  const now = Date.now();
  const list = { ...(await settings.toSend.getValue()) };
  if (!(await settings.takenUp.getValue())) {
    await settings.takenUp.setValue(true);
    for (const [site, entry] of Object.entries(list))
      if (dueAt(entry) !== null)
        list[site] = { ...entry, changes: { first: now, last: now } };
    if (Object.keys(list).length) await settings.toSend.setValue(list);
  }
  if (!(await browser.alarms.get(ALARM))) await setAlarm(list, now + REST);
}

/** Forget the list, its alarm and the names of the wanted sites: the switch is off. In line only. */
export async function forgetAll(): Promise<void> {
  await settings.toSend.removeValue();
  await settings.wantedSites.removeValue();
  await browser.alarms.clear(ALARM);
}
