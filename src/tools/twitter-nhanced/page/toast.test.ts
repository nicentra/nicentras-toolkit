import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { say, sayStep } from "./toast";

beforeEach(() => {
  vi.useFakeTimers();
  document.body.replaceChildren();
});
afterEach(() => vi.useRealTimers());

const shown = () => !!document.querySelector(".tnx-toast.tnx-show");

it("stays as long as a step is under way, and a while with what came of it", () => {
  sayStep("Liking…");
  vi.advanceTimersByTime(30_000);
  expect(shown()).toBe(true);

  say("Copied the link and liked.");
  vi.advanceTimersByTime(5_900);
  expect(shown()).toBe(true);
  vi.advanceTimersByTime(200);
  expect(shown()).toBe(false);
});

it("stays longer with what was not done, and the longer the more there is to read", () => {
  say("Not liked.", { failed: true });
  vi.advanceTimersByTime(7_900);
  expect(shown()).toBe(true);
  vi.advanceTimersByTime(200);
  expect(shown()).toBe(false);

  say("x".repeat(200), { failed: true });
  vi.advanceTimersByTime(13_900);
  expect(shown()).toBe(true);
  vi.advanceTimersByTime(200);
  expect(shown()).toBe(false);
});

it("is not hidden in the middle of a step by the words before it", () => {
  say("Copied the link and liked.");
  vi.advanceTimersByTime(5_000);
  sayStep("Taking back the like…");
  vi.advanceTimersByTime(5_000);
  expect(shown()).toBe(true);
});
