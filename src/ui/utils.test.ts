// @vitest-environment node
import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn", () => {
  it("takes a step of the type scale for a size, and keeps the colour beside it", () => {
    // Taken for a colour, `text-xs-plus` would put the muted one out.
    expect(cn("text-muted-foreground", "text-xs-plus")).toBe(
      "text-muted-foreground text-xs-plus",
    );
    expect(cn("text-2xs text-brand", "text-3xs")).toBe("text-brand text-3xs");
  });

  it("lets a step of the scale take the place of another size", () => {
    expect(cn("text-sm font-medium", "text-xs-plus")).toBe("font-medium text-xs-plus");
    expect(cn("text-xs-plus", "text-sm")).toBe("text-sm");
  });
});
