// What a page's own requests came to, as the browser notes them once they are
// answered, in the test's hands: happy-dom has no `PerformanceObserver` that
// hears of any.
import { vi } from "vitest";

/** Put a `PerformanceObserver` in place that hears of what the test says was answered. */
export function resourceTimings() {
  const observers = new Set<StandInObserver>();
  class StandInObserver {
    hears: (list: { getEntries: () => { name: string }[] }) => void;
    constructor(hears: StandInObserver["hears"]) {
      this.hears = hears;
    }
    observe() {
      observers.add(this);
    }
    disconnect() {
      observers.delete(this);
    }
  }
  vi.stubGlobal("PerformanceObserver", StandInObserver);
  return {
    /** The requests to `addresses` were answered, as one batch of the browser's. */
    answers: (...addresses: string[]) => {
      const entries = addresses.map((name) => ({ name }));
      for (const { hears } of observers) hears({ getEntries: () => entries });
    },
    /** How many observers hear of the page's requests now. */
    observed: () => observers.size,
  };
}
