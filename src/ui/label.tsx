import type * as React from "react";

import { cn, tw } from "@/ui/utils";

/**
 * The small upper-case words over a field in a dialog (`Label`'s
 * `eyebrow`), and over a few fields that go together where they are a
 * heading and not a label.
 */
export const EYEBROW = tw`text-2xs font-medium tracking-wider text-muted-foreground uppercase`;

function Label({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"label"> & {
  /** `eyebrow`: the small upper-case label over a field in a dialog. */
  variant?: "default" | "eyebrow";
}) {
  return (
    // oxlint-disable-next-line jsx-a11y/label-has-associated-control -- generic wrapper; callers pass htmlFor or nest the control
    // biome-ignore lint/a11y/noLabelWithoutControl: generic wrapper; callers pass htmlFor or nest the control
    <label
      data-slot="label"
      className={cn(
        "flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        variant === "eyebrow" && EYEBROW,
        className,
      )}
      {...props}
    />
  );
}

export { Label };
