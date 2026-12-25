// Sending by itself (#4): a site that "Send sessions" sends is sent again when
// its session changes in the browser, where the owner has turned that on
// (`settings.sendOnChange`). This hears of the changes and tries the sites
// that wait (`to-send.ts`); `send.ts` sends them.
//
// The background script is an event page, which Firefox stops when it is idle
// and starts again for an event it listened for. How it does that (read in
// Firefox 162's own code, `EventManager` of `ExtensionCommon.sys.mjs`, and
// measured there) is what the listening goes by:
// - Firefox starts the script for a listener only where it was added while
//   the script began to run, before anything was awaited. One added later is
//   heard while the script runs, and wakes nothing.
// - It goes on starting the script for a listener that was taken away. Only a
//   start in which the listener is not added again ends that.
// So whether to listen for cookies has to be known at once, before the
// storage, which answers later, is read: the switch is mirrored in the
// background page's `localStorage`. And once the switch is changed, the
// script is started once more as soon as it has stopped, by an alarm, so that
// Firefox goes by the switch from then on. While the switch is off, a
// cookie's change starts nothing.
//
// `cookies.onChanged` hands over the whole cookie. Where it belongs and which
// store it is in is all that is taken of it.
import { type Browser, browser } from "wxt/browser";
import { askWanted, sendByItself } from "./send";
import { type CookiePlace, inOwnTab, isOfSession, isReadFrom } from "./session";
import * as settings from "./settings";
import {
  ALARM,
  dueBy,
  forgetAll,
  heldByApp,
  inLine,
  listNow,
  noteChanges,
  RETRY,
  setNextTry,
  takeUp,
} from "./to-send";

/** A private window's cookie store: what is signed in to there is not meant to be kept. */
const PRIVATE_STORE = "firefox-private";

/** The alarm that starts the script once more after the switch was changed. */
export const START_ANEW = "mediaToolkit.startAnew";
/** How long after the script is told that it is stopped that alarm comes, in ms. It took 5 to stop. */
const STOPS_WITHIN = 200;

/** The switch's mirror in the background page's `localStorage`: there while it is on. */
export const MIRROR = "mediaToolkit.sendOnChange";

/** Whether this run of the script hears of cookies' changes. */
let hearing = false;
/** Whether it was begun with that listener, which is what Firefox goes by once it is stopped. */
let begunHearing = false;

/** Listen, from the background script, as it begins to run. */
export function listen(): void {
  browser.alarms.onAlarm.addListener(onAlarm);
  // Has Firefox start the script as it starts itself, which takes the list up
  // again. It started it before too, as long as the script listened for
  // nothing that Firefox wakes it for.
  browser.runtime.onStartup.addListener(() => undefined);
  hearing = false;
  begunHearing = mirrored();
  if (begunHearing) hear();
  follow().catch(() => undefined);
}

/** The switch was changed on the options page: do as it says from now on. */
export async function followSwitch(): Promise<null> {
  await follow();
  if (hearing) await askWanted();
  return null;
}

/**
 * A page of the extension was opened, and the app answered it: send what the
 * app alone kept from being sent.
 */
export async function appAnswered(): Promise<void> {
  if (!hearing) return;
  // The app was not there when the switch was turned on.
  if ((await settings.wantedSites.getValue()) === null) await askWanted();
  await oneTry(async () => heldByApp(await listNow(), { refused: true }));
}

/** Do as the switch says in this run of the script, and have the next one know. */
function follow(): Promise<void> {
  return inLine(async () => {
    const on = await settings.sendOnChange.getValue();
    const heard = hearing;
    if (on) hear();
    else stopHearing();
    mirror(on);
    if (
      hearing !== begunHearing &&
      !browser.runtime.onSuspend.hasListener(startOnceMore)
    )
      browser.runtime.onSuspend.addListener(startOnceMore);
    if (on) await takeUp();
    else if (heard) await forgetAll();
  });
}

function hear(): void {
  if (!hearing) browser.cookies.onChanged.addListener(onCookieChanged);
  hearing = true;
}

function stopHearing(): void {
  if (hearing) browser.cookies.onChanged.removeListener(onCookieChanged);
  hearing = false;
}

/**
 * The script is about to be stopped: have it started once more where Firefox
 * would go by the switch as it was. Not where the mirror could not be kept,
 * as the next run would begin no other than this one.
 */
async function startOnceMore(): Promise<void> {
  if (hearing !== begunHearing && mirrored() === hearing)
    await browser.alarms.create(START_ANEW, { when: Date.now() + STOPS_WITHIN });
}

function mirrored(): boolean {
  try {
    return localStorage.getItem(MIRROR) !== null;
  } catch {
    return false;
  }
}

function mirror(on: boolean): void {
  try {
    if (on) localStorage.setItem(MIRROR, "on");
    else localStorage.removeItem(MIRROR);
  } catch {
    // Without it, changes are heard only while the script runs.
  }
}

/** What is taken of a cookie that changed. */
type Change = CookiePlace & { storeId: string; at: number };

/** The changes heard and not yet written down, one of each place, the last. */
const heard = new Map<string, Change>();

function onCookieChanged({ cookie }: Browser.cookies.CookieChangeInfo): void {
  const { domain, partitionKey, storeId } = cookie;
  if (storeId === PRIVATE_STORE || inOwnTab(domain, storeId)) return;
  const first = !heard.size;
  heard.set(JSON.stringify([domain, partitionKey, storeId]), {
    domain,
    partitionKey,
    storeId,
    at: Date.now(),
  });
  if (first) inLine(writeDown).catch(() => undefined);
}

/** Write down the sites that the changes heard are of. */
async function writeDown(): Promise<void> {
  const changes = [...heard.values()];
  heard.clear();
  const wanted = (await settings.wantedSites.getValue()) ?? [];
  const chosen = await settings.chosenStores.getValue();
  const sentFrom = await settings.sentFrom.getValue();
  const changed = new Map<string, number>();
  for (const site of wanted) {
    for (const { storeId, at, ...place } of changes) {
      if (!isOfSession(place, site) || (changed.get(site) ?? 0) >= at) continue;
      // The store the app's session came from counts also where a visit in
      // another one has the site read from there: its row then says why it waits.
      if (storeId === sentFrom[site] || (await isReadFrom(site, storeId, chosen[site])))
        changed.set(site, at);
    }
  }
  if (changed.size) await noteChanges(changed);
}

function onAlarm({ name }: Browser.alarms.Alarm): void {
  if (name !== ALARM) return;
  oneTry(async () => {
    const list = await listNow();
    const due = dueBy(list, Date.now());
    return due.length ? [...new Set([...due, ...heldByApp(list)])] : [];
  }).catch(() => undefined);
}

/** The tries, one after the other. */
let tries: Promise<void> = Promise.resolve();

/** Send the sites that `pick` finds waiting, once no other try is under way. */
function oneTry(pick: () => Promise<string[]>): Promise<void> {
  tries = tries
    .catch(() => undefined)
    .then(async () => {
      const sites = await pick();
      if (sites.length) {
        // Should the script be cut off before the try is through.
        await browser.alarms.create(ALARM, { when: Date.now() + RETRY });
        await sendByItself(sites);
      }
      await setNextTry();
    });
  return tries;
}
