import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { say, sayStep, stepToast } from "./toast";

beforeEach(() => {
  vi.useFakeTimers();
  document.body.replaceChildren();
});
afterEach(() => vi.useRealTimers());

const shown = () => !!document.querySelector(".pnx-toast.pnx-show");

it("stays as long as a step is under way, and a while with what came of it", () => {
  sayStep("Following the artist…");
  vi.advanceTimersByTime(30_000);
  expect(shown()).toBe(true);

  say("Copied the link and bookmarked.");
  vi.advanceTimersByTime(5_900);
  expect(shown()).toBe(true);
  vi.advanceTimersByTime(200);
  expect(shown()).toBe(false);
});

it("stays longer with what was not done, and the longer the more there is to read", () => {
  say("Not bookmarked.", { failed: true });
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
  say("Copied the link and bookmarked.");
  vi.advanceTimersByTime(5_000);
  sayStep("Taking back the bookmark…");
  vi.advanceTimersByTime(5_000);
  expect(shown()).toBe(true);
});

it("stays longer in the preview too with what was not done, in its own look", () => {
  const went = stepToast();
  const fell = stepToast();
  went.step("Copied the link. Bookmarking…");
  fell.step("Copied the link. Bookmarking…");
  went.end("Copied the link and bookmarked.");
  fell.end("Not bookmarked.", { failed: true });

  const looks = () =>
    [...document.querySelectorAll(".pnx-toasts .pnx-toast")].map((toast) => [
      toast.textContent,
      toast.classList.contains("pnx-failed"),
    ]);
  vi.advanceTimersByTime(5_900);
  expect(looks()).toEqual([
    ["Copied the link and bookmarked.", false],
    ["Not bookmarked.", true],
  ]);
  vi.advanceTimersByTime(200);
  expect(looks()).toEqual([["Not bookmarked.", true]]);
  vi.advanceTimersByTime(2_000);
  expect(document.querySelector(".pnx-toasts")).toBeNull();
});
