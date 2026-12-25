// The clock in a unit test's hands, with the browser's alarms on it: each
// comes in its time, as Firefox has them come, and once.
import { vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

/** Stop the clock at `at`, for `pass` to move on. Timers run as they do. */
export function stopClock(at: number): void {
  vi.useFakeTimers({ toFake: ["Date"], now: at });
}

/** Let what is under way in the background script come to rest. */
export async function quiet(): Promise<void> {
  for (let turn = 0; turn < 25; turn++)
    await new Promise((resolve) => setImmediate(resolve));
}

/** Let `ms` pass: what an alarm starts is through before the clock goes on. */
export async function pass(ms: number): Promise<void> {
  const until = Date.now() + ms;
  await quiet();
  for (;;) {
    const [next] = (await fakeBrowser.alarms.getAll()).toSorted(
      (one, other) => one.scheduledTime - other.scheduledTime,
    );
    if (!next || next.scheduledTime > until) break;
    vi.setSystemTime(Math.max(next.scheduledTime, Date.now()));
    await fakeBrowser.alarms.clear(next.name);
    await fakeBrowser.alarms.onAlarm.trigger(next);
    await quiet();
  }
  vi.setSystemTime(until);
  await quiet();
}

/** The alarms that are set, by name, and in how many ms each comes. */
export async function alarms(): Promise<Record<string, number>> {
  return Object.fromEntries(
    (await fakeBrowser.alarms.getAll()).map(({ name, scheduledTime }) => [
      name,
      scheduledTime - Date.now(),
    ]),
  );
}
