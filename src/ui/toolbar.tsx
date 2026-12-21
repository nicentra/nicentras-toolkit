import type * as React from "react";

import { cn } from "@/ui/utils";

/**
 * A page's bar (#1030): its filter, its counts and its controls in a row of
 * glass above its cards or its files, which rises in with the page. A bar
 * that stays at the top while the page scrolls under it (`sticky`) floats
 * over the entries of a listing, so a press on it starts no rectangle
 * (`data-no-marquee`). Each page says its margin and its place in the
 * stagger (`[--i:…]`) as `className`; `glass={false}` is the plain `surface`
 * of a card, the Thumbnail Fixer's.
 */
function Toolbar({
  className,
  sticky = false,
  glass = true,
  ...props
}: React.ComponentProps<"div"> & {
  /** Whether it stays at the top of the window while the page scrolls. */
  sticky?: boolean;
  /** Whether it is glass, as what floats over a page is, or a card's surface. */
  glass?: boolean;
}) {
  return (
    <div
      data-slot="toolbar"
      data-no-marquee={sticky || undefined}
      className={cn(
        "flex rise flex-wrap items-center gap-2 rounded-2xl p-2",
        glass ? "surface-glass" : "surface",
        sticky && "sticky top-16 z-20 md:top-3",
        className,
      )}
      {...props}
    />
  );
}

export { Toolbar };
