import { describe, expect, it } from "vitest";
import { keyAction } from "./keys";

/** What the preview does for a key pressed alone, no control having the focus. */
const does = (key: string) =>
  keyAction({ key, ctrlKey: false, metaKey: false, altKey: false }, false);

describe("a key pressed while pixiv's preview is open", () => {
  it.each([
    ["a", "ArrowLeft", "previousWork"],
    ["d", "ArrowRight", "nextWork"],
    ["w", "ArrowUp", "previousImage"],
    ["s", "ArrowDown", "nextImage"],
  ])("does for %s what it does for %s", (letter, arrow, action) => {
    expect(does(arrow)).toEqual({ action });
    expect(does(letter)).toEqual({ action });
    // With Shift or Caps Lock too.
    expect(does(letter.toUpperCase())).toEqual({ action });
  });

  it("shares with E, and keeps the other keys it had", () => {
    expect(
      Object.fromEntries(
        ["e", "Escape", "t", "Enter", " ", "f", "q"].map((key) => [key, does(key)]),
      ),
    ).toEqual({
      e: { action: "share" },
      Escape: { action: "escape" },
      t: { action: "tags" },
      Enter: { action: "open" },
      " ": { action: "playPause" },
      f: { action: "bookmark" },
      q: { action: null },
    });
  });
});
