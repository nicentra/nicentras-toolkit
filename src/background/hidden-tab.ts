// The one tab the background script works in out of sight (#76): Danbooru
// nHanced's preview shares a post's source in it, on Twitter (Twitter
// nHanced's `shareOnX`) and on pixiv (Pixiv nHanced's `shareOnPixiv`). It is
// no tool's own, as `awake.ts` is not.
//
// - It is a tab of Firefox's default cookie store, made in the background at
//   about:blank and hidden at once (`tabs.hide`, the `tabHide` permission),
//   before it goes anywhere. It sits in the tab strip between the two calls
//   for a few milliseconds: 1 to 50 as a rule, measured in Firefox 162.
//   Firefox's `tabs.hide` passes over a tab it may not hide (the selected
//   one, a pinned one) and answers the ids it hid: where it did not hide
//   it, the jobs run in the tab as it is, in the background.
// - Jobs run one at a time, in the order they were asked (`inHiddenTab`):
//   the tab is sent to the job's page, and the job works there once Firefox
//   says the tab is loading that page. The next job reuses the tab, and where
//   the page it is on runs at full speed and can go to the next job's by itself
//   (`within`, #99), no page is loaded again.
// - While a job is under way, and until what it left is over, the tab's page
//   runs at full speed (`full-speed.ts`), as Firefox slows down a page that is
//   not shown. Between two jobs it is as slow as Firefox wants it.
// - A page is left alone once a job is through for as long as the job says
//   (`settle`), so that what the job asked of the site is not cut off by the
//   next load. A job that goes on within the page cuts nothing off, and does
//   not wait for that.
// - That is `tabs.onUpdated`'s `{status: "loading", url}`, a location
//   change while a document loads, `url` being the job's page or one it is
//   sent on to (Twitter sends `/i/status/<id>` on to `/<user>/status/<id>`).
//   Before it, the page before may still be in the tab, and would answer a
//   question meant for the next one: a load begins with a "loading" that
//   names no address, while that page is still there; and a new tab's
//   about:blank sends a "loading" and a "complete" of its own, even after it
//   was hidden (Firefox 162).
// - The tab is closed once no job has run or waited for `IDLE`. It is closed
//   after a job too, where what is in it is not known: the job's page did not
//   begin to load in time, the job says that its page did not answer
//   (`keeps`), or the job failed. A load may then still be under way in the
//   tab, whose end the next job's page would be taken for.
// - The tab is the owner's once they show it (it is no longer hidden) or
//   close it: the extension never touches it again, and the next job opens a
//   new one. That is looked at as each job begins and before the idle close.
//   It is never closed while a job runs or waits.
// - The background script is kept awake from the first job until the tab is
//   closed: stopped during the idle wait, it would leave the tab open and
//   hidden. A browser that quits in those seconds may restore the tab hidden
//   at its next start. The extension cannot tell its own hidden tab from
//   another extension's then, and closes no tab it did not open since it
//   started.
//
// Beside it, `openHidden` and `closeHidden` are the making and the closing of
// such a tab for work that has one of its own: Media Toolkit reads a site's
// page in the container the site is signed in to, which the one tab is not in,
// and closes the tab as soon as the page is read.
import { type Browser, browser } from "wxt/browser";
import { keptAwake } from "./awake";
import { type Speed, speedOf } from "./full-speed";

/** How long the tab is kept once no job has run or waited, in ms. */
export const IDLE = 30_000;

/** The default cookie store: no container, no private window. */
const DEFAULT_STORE = "firefox-default";

/** Firefox's properties of a new tab, which the types (Chrome's) lack: its cookie store. */
interface FirefoxCreateProperties extends Browser.tabs.CreateProperties {
  cookieStoreId?: string;
}

/** Firefox's tab, which the types (Chrome's) lack: whether it is hidden. */
interface FirefoxTab extends Browser.tabs.Tab {
  hidden?: boolean;
}

/** Firefox's tabs API, with what the types (Chrome's) lack of it. */
type FirefoxTabs = typeof browser.tabs & {
  /** Hide tabs: it answers the ids of those it hid, and passes over one it may not. */
  hide(tabIds: number | number[]): Promise<number[]>;
};

/** What a job says of its turn: that it waits for one before it, and that it begins. */
export type Turn = {
  /** Said at once where the job waits for one before it. */
  waiting?: () => void;
  /** Said once the job's turn has come, before the tab is sent to its page. */
  begins?: () => void;
};

/** How a job is done in the tab, beside its address and its work. */
export type HiddenJob<T> = Turn & {
  /**
   * Whether an address Firefox shows the tab loading is the job's page: the
   * address it was sent to, or one that sends it on.
   */
  arrived: (url: string) => boolean;
  /** How long the page may take to begin loading, in ms. */
  come: number;
  /**
   * Whether the page the tab is on goes to the job's page without a load, and
   * is there: asked of a tab that a job before has worked in, whose page runs
   * at full speed. Where it says no, the job's page is loaded.
   */
  within?: (tabId: number) => Promise<boolean>;
  /**
   * What the page is to be left alone for once the work is through, before
   * another page is loaded in its place: nothing unless it says so. A job that
   * goes on within the page does not wait for it.
   */
  settle?: (value: T, tabId: number) => Promise<unknown> | undefined;
  /** Whether the next job can count on the page as the work left it: yes unless it says no. */
  keeps?: (value: T) => boolean;
};

/** What came of a job: what its work came to, or that its page did not begin to load in time. */
export type InHiddenTab<T> = { value: T } | { notThere: true };

/** A tab the extension made: its id, and whether Firefox hid it. */
export type OwnTab = { id: number; hidden: boolean };

/** The one tab, with what its jobs leave for the next. */
type WorkTab = OwnTab & {
  /** What has its page run at full speed while a job is under way. */
  speed: Speed;
  /** How many jobs have begun in it. */
  jobs: number;
  /** What the page it is on is left alone for still (`settle`), until it is over. */
  settling: Promise<void> | null;
};

/** The tab, while there is one. */
let tab: WorkTab | null = null;
/** What the next job waits for: the jobs before it, a close. */
let line: Promise<void> = Promise.resolve();
/** The jobs asked and not through. */
let asked = 0;
let idle: ReturnType<typeof setTimeout> | undefined;
/** What lets Firefox stop the background script again, while it is kept awake. */
let letGo: (() => void) | null = null;

/**
 * Do `work` in the hidden tab, once its page is the job's, after every job
 * asked before it: the page that the last job left goes there by itself where
 * it can (`within`), else the tab is sent to `url`, and Firefox says that it is
 * loading the job's page there. It is given the tab's id, and its value comes
 * back as soon as it is through.
 */
export function inHiddenTab<T>(
  url: string,
  work: (tabId: number) => Promise<T>,
  job: HiddenJob<T>,
): Promise<InHiddenTab<T>> {
  if (asked) job.waiting?.();
  asked++;
  clearTimeout(idle);
  idle = undefined;
  stayAwake();
  const done = line.then(() => run(url, work, job));
  const through = () => {
    asked--;
    if (!asked) rest();
  };
  line = done.then(through, through);
  return done;
}

async function run<T>(
  url: string,
  work: (tabId: number) => Promise<T>,
  job: HiddenJob<T>,
): Promise<InHiddenTab<T>> {
  const own = await ownTab();
  const { id, speed } = own;
  const mine = ++own.jobs;
  const within = mine > 1 ? job.within : undefined;
  if (own.settling && !within) {
    job.waiting?.();
    await own.settling;
  }
  job.begins?.();
  let keep = false;
  try {
    const fast = speed.go(new URL(url).origin);
    // A page that Firefox slows down still has its frames further apart the
    // longer it is there: a new one is sooner through.
    if (!(within && (await fast) && (await within(id)))) {
      await own.settling;
      if (!(await sendTo(id, url, job))) return { notThere: true };
    }
    const value = await work(id);
    keep = job.keeps?.(value) ?? true;
    const settled = Promise.resolve(job.settle?.(value, id)).then(
      () => undefined,
      () => undefined,
    );
    own.settling = settled;
    void settled.then(() => {
      if (own.settling === settled) own.settling = null;
      // A job that has begun since has the page at full speed still.
      if (own.jobs === mine) void speed.stop();
    });
    return { value };
  } finally {
    if (!keep) await closeTab();
  }
}

/** The tab, where it is still the extension's; else a new one, made and hidden. */
async function ownTab(): Promise<WorkTab> {
  if (tab && (await stillOwn(tab))) return tab;
  tab = null;
  const own = await openHidden(DEFAULT_STORE);
  tab = { ...own, speed: speedOf(own.id), jobs: 0, settling: null };
  return tab;
}

/**
 * Make a tab in the cookie store `storeId`, in the background, and hide it
 * before it goes anywhere: it is at about:blank, for its maker to send on.
 */
export async function openHidden(storeId: string): Promise<OwnTab> {
  const properties: FirefoxCreateProperties = {
    url: "about:blank",
    active: false,
    cookieStoreId: storeId,
  };
  const { id } = await browser.tabs.create(properties);
  if (id === undefined) throw new Error("Firefox gave the new tab no id.");
  return { id, hidden: await hide(id) };
}

/** Close a tab the extension made, unless it is the owner's now: shown, or closed. */
export async function closeHidden(own: OwnTab): Promise<void> {
  if (await stillOwn(own)) await browser.tabs.remove(own.id).catch(() => undefined);
}

/** Hide the tab: whether Firefox did. */
async function hide(id: number): Promise<boolean> {
  try {
    return (await (browser.tabs as FirefoxTabs).hide(id)).includes(id);
  } catch {
    return false;
  }
}

/** Whether the tab is still the extension's: there, and hidden where Firefox hid it. */
async function stillOwn({ id, hidden }: OwnTab): Promise<boolean> {
  try {
    const now: FirefoxTab | undefined = await browser.tabs.get(id);
    return !!now && (!hidden || now.hidden === true);
  } catch {
    // Firefox has no such tab: it was closed.
    return false;
  }
}

/** Close the tab, unless it is the owner's now, and forget it either way. */
async function closeTab(): Promise<void> {
  const own = tab;
  tab = null;
  if (!own) return;
  // The owner's, where they showed it: as Firefox has it again.
  await own.speed.stop();
  await closeHidden(own);
}

/**
 * Send the tab to `url`, and wait for Firefox to say that it is loading the
 * job's page there: whether it did in time, while the tab was there.
 */
function sendTo(
  id: number,
  url: string,
  { arrived, come }: Pick<HiddenJob<unknown>, "arrived" | "come">,
): Promise<boolean> {
  return new Promise((resolve) => {
    const heard = (tabId: number, change: Browser.tabs.OnUpdatedInfo) => {
      if (
        tabId === id &&
        change.status === "loading" &&
        change.url !== undefined &&
        arrived(change.url)
      )
        end(true);
    };
    const gone = (tabId: number) => {
      if (tabId === id) end(false);
    };
    const timer = setTimeout(() => end(false), come);
    function end(came: boolean) {
      clearTimeout(timer);
      browser.tabs.onUpdated.removeListener(heard);
      browser.tabs.onRemoved.removeListener(gone);
      resolve(came);
    }
    browser.tabs.onUpdated.addListener(heard);
    browser.tabs.onRemoved.addListener(gone);
    browser.tabs.update(id, { url }).catch(() => end(false));
  });
}

/** Once nothing is asked: close the tab after `IDLE`, or let the script go at once where there is none. */
function rest(): void {
  if (!tab) {
    release();
    return;
  }
  idle = setTimeout(() => {
    idle = undefined;
    line = line.then(async () => {
      // A job asked since has the tab.
      if (asked) return;
      await closeTab();
      release();
    });
  }, IDLE);
}

/** Keep the background script awake until `release`. */
function stayAwake(): void {
  if (letGo) return;
  void keptAwake(
    () =>
      new Promise<void>((resolve) => {
        letGo = resolve;
      }),
  );
}

function release(): void {
  letGo?.();
  letGo = null;
}
