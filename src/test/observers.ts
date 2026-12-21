// Stand-ins for browser observers the test DOM does not provide.
//
// A part of Media Toolkit's `src/test/observers.ts`: its
// `heldIntersectionObserver`, which the options page's sidebar is tested
// with, as the app's is.
import { act } from "@testing-library/react";
import { vi } from "vitest";

/** What an observer is told of an element, as a browser tells it. */
function entryOf(target: Element, ratio: number) {
  return {
    target,
    isIntersecting: ratio > 0,
    intersectionRatio: ratio,
    boundingClientRect: target.getBoundingClientRect(),
  };
}

/**
 * Replace `IntersectionObserver` for the current test with one whose elements
 * are in view as the test says: none at first, then `show` says how much of
 * each element is in view (0 for none, 1 for all of it) and tells every
 * observer watching it. `watched` is every element watched now.
 */
export function heldIntersectionObserver() {
  const observers = new Set<HeldObserver>();
  class HeldObserver {
    readonly elements = new Set<Element>();
    constructor(readonly callback: (entries: unknown[]) => void) {
      observers.add(this);
    }
    observe(element: Element) {
      this.elements.add(element);
    }
    unobserve(element: Element) {
      this.elements.delete(element);
    }
    disconnect() {
      this.elements.clear();
      observers.delete(this);
    }
  }
  vi.stubGlobal("IntersectionObserver", HeldObserver);
  return {
    watched: () => [...observers].flatMap((observer) => [...observer.elements]),
    show(element: Element, ratio = 1) {
      act(() => {
        for (const observer of observers) {
          if (observer.elements.has(element)) {
            observer.callback([entryOf(element, ratio)]);
          }
        }
      });
    },
  };
}
