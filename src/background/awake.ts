// What keeps the background script awake while a tool's background part does
// something that takes its time: Media Toolkit's sending and check, EH
// nHanced's sending of a torrent.
//
// The background script is an event page, which Firefox stops once it has
// been idle for `extensions.background.idle.timeout` (30 seconds by
// default). Firefox counts as busy a call of the extension API that it
// answers in its own process; a `fetch` under way, a page waiting for the
// answer to its message, and a port that is open (with the messages on it)
// do not count (#7, and #48 for the port). Each call that Firefox answers in
// its own process starts the idle time again.
import { browser } from "wxt/browser";

/** How often work under way calls the extension API, in ms. */
export const AWAKE_EVERY = 1_000;

/** How many pieces of work the script is kept awake for, of every tool. */
let waitedFor = 0;
let awake: ReturnType<typeof setInterval> | undefined;

/**
 * Do `work` with the background script kept awake until it is through, and
 * let Firefox stop the script again once nothing is waited for.
 */
export async function keptAwake<T>(work: () => Promise<T>): Promise<T> {
  waitedFor++;
  awake ??= setInterval(stir, AWAKE_EVERY);
  try {
    return await work();
  } finally {
    waitedFor--;
    if (!waitedFor) {
      clearInterval(awake);
      awake = undefined;
    }
  }
}

/** One call that Firefox answers in its own process, which is all that counts. */
async function stir(): Promise<void> {
  try {
    await browser.runtime.getPlatformInfo();
  } catch {
    // Nothing to do: the next one comes in a moment.
  }
}
