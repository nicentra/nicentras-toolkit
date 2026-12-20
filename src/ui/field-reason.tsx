import type * as React from "react";

import { cn, tw } from "@/ui/utils";

/** What the line is: the server refused what was typed (`warn`), or asking failed (`danger`). */
const TONES = {
  warn: tw`text-warning`,
  danger: tw`text-destructive`,
} as const;

/** How large it is: a dialog's (`default`), a row's (`sm`), a card's on the Downloads page (`xs`). */
const SIZES = {
  default: tw`text-sm`,
  sm: tw`text-xs-plus`,
  xs: tw`text-2xs leading-snug`,
} as const;

/**
 * Why a field's value was refused, or what failed, said under it: an alert,
 * so that a screen reader says it as it comes, and an `id` for the field's
 * `aria-describedby`. Nothing is drawn where there is nothing to say.
 */
function FieldReason({
  tone = "warn",
  size = "default",
  as: Element = "p",
  className,
  children,
  ...props
}: React.ComponentProps<"p"> & {
  tone?: keyof typeof TONES;
  size?: keyof typeof SIZES;
  /** `div` for a reason that holds a list or paragraphs of its own. */
  as?: "p" | "div";
}) {
  if (
    children === null ||
    children === undefined ||
    children === false ||
    children === ""
  )
    return null;
  return (
    <Element
      role="alert"
      data-slot="field-reason"
      className={cn(SIZES[size], TONES[tone], className)}
      {...props}
    >
      {children}
    </Element>
  );
}

export { FieldReason };
