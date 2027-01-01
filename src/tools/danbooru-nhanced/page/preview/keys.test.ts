import { describe, expect, it } from "vitest";
import { keyAction } from "./keys";

const key = (
  name: string,
  chord: Partial<Record<"ctrlKey" | "metaKey" | "altKey", boolean>> = {},
) => ({
  key: name,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...chord,
});

describe("a key pressed while the preview is open", () => {
  it("does what the preview has it do, a letter in either case", () => {
    const actions = Object.fromEntries(
      [
        "ArrowLeft",
        "ArrowRight",
        "Escape",
        "t",
        "ArrowDown",
        "Enter",
        " ",
        "f",
        "w",
        "s",
        "m",
        "a",
        "d",
        "e",
      ].map((name) => [name, keyAction(key(name), false)]),
    );

    expect(actions).toEqual({
      ArrowLeft: { action: "previous" },
      ArrowRight: { action: "next" },
      Escape: { action: "escape" },
      t: { action: "tags" },
      ArrowDown: { action: "close" },
      Enter: { action: "openPost" },
      " ": { action: "playPause" },
      f: { action: "favorite" },
      w: { action: "upvote" },
      s: { action: "downvote" },
      m: { action: "sound" },
      a: { action: "previous" },
      d: { action: "next" },
      e: { action: "share" },
    });
    expect(keyAction(key("F"), false)).toEqual({ action: "favorite" });
  });

  it("is kept from the site, doing nothing, where the preview has no use for it", () => {
    expect(keyAction(key("q"), false)).toEqual({ action: null });
    expect(keyAction(key("ArrowUp"), false)).toEqual({ action: null });
    expect(keyAction(key("PageDown"), false)).toEqual({ action: null });
    expect(keyAction(key("constructor"), false)).toEqual({ action: null });
  });

  it("is left to the browser in a chord, as Tab, and as Enter or Space on a control", () => {
    expect(keyAction(key("f", { ctrlKey: true }), false)).toBe("pass");
    expect(keyAction(key("ArrowRight", { altKey: true }), false)).toBe("pass");
    expect(keyAction(key("w", { metaKey: true }), false)).toBe("pass");
    expect(keyAction(key("Tab"), false)).toBe("pass");
    expect(keyAction(key("Enter"), true)).toBe("pass");
    expect(keyAction(key(" "), true)).toBe("pass");
    expect(keyAction(key("f"), true)).toEqual({ action: "favorite" });
  });
});
