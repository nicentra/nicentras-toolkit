import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";
import type { ComponentProps } from "react";

import { Button } from "@/ui/button";
import { cn, tw } from "@/ui/utils";

const badgeVariants = cva(
  "group/badge inline-flex h-[1.375rem] w-fit shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-full border border-transparent px-2 text-2xs font-medium tracking-wide whitespace-nowrap transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        secondary: "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
        destructive: "border-destructive/30 bg-destructive/12 text-destructive",
        outline: "border-border text-foreground [a]:hover:bg-muted",
        ghost: "hover:bg-muted hover:text-muted-foreground",
        link: "text-brand underline-offset-4 hover:underline",
        // App tones.
        muted: "border-line bg-tint-1 text-muted-foreground",
        accent: "border-brand/30 bg-brand/12 text-brand",
        warn: "border-warning/30 bg-warning/12 text-warning",
        ok: "border-success/30 bg-success/12 text-success",
        danger: "border-destructive/30 bg-destructive/12 text-destructive",
        // Over a picture (#1029): a mark in the corner of a tile's or a
        // card's picture, white on dark glass. It is no pill, so it sets its
        // own radius, height and size. No blur under it (#1042): a listing
        // has several on each of its tiles, and each blur is drawn again
        // whenever what is under it moves.
        over: "h-auto justify-start gap-1 rounded-md border-line bg-scrim px-1.5 py-0.5 text-2xs tracking-normal text-white",
        // The same for figures: a length, what a post holds. No rim, and
        // the figures in monospace.
        overMono:
          "h-auto justify-start gap-1 rounded-md border-0 bg-scrim px-1.5 py-0.5 font-mono text-2xs tracking-normal text-white tabular",
      },
      size: {
        default: "",
        // A chip (#1036): a name a file has, is offered or is picked, at a
        // field's text size, and where it ends in its round buttons
        // (`BadgeButton`, `BadgeRemove`) with less room after them. One
        // height, in a list of chips and in a field's line alike, as high as
        // a small field holds.
        chip: "h-6.5 gap-1 px-2 text-xs tracking-normal has-data-[slot=badge-button]:pr-0.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Badge({
  className,
  variant = "default",
  size = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant, size }), className),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  });
}

/**
 * A chip, or a mark of one, for what is not there yet or not everywhere: a
 * name no tag or actress has, a tag only some of the files have. One look
 * (#1036), over whatever tone it is given.
 */
const DASHED = tw`border-dashed border-line-strong bg-transparent`;

/** The round button's size, by the badge it is in. */
const BADGE_BUTTON_SIZES = {
  // A `chip`'s.
  default: "size-5 rounded-full",
  // A badge of the default size: an actress's other names, a tag's aliases.
  xs: "size-4 rounded-sm [&_svg:not([class*='size-'])]:size-2.5",
} as const;

type BadgeButtonProps = Omit<ComponentProps<typeof Button>, "variant" | "size"> & {
  size?: keyof typeof BADGE_BUTTON_SIZES;
};

/**
 * A round button in a chip (#1036), of what can be done to it: give it to
 * every file, split it into its words. The chips' own look, which the
 * button that joins two chips beside them has as well. It is icon-only:
 * its caller gives it an `aria-label` and a `Tip`.
 */
function BadgeButton({ size = "default", className, ...props }: BadgeButtonProps) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      className={cn(BADGE_BUTTON_SIZES[size], className)}
      {...props}
      // After what it is handed: a `Tip` around it hands it the trigger's.
      // The chip it ends goes by it (`has-data-[slot=badge-button]`).
      data-slot="badge-button"
    />
  );
}

/** The × that takes a chip away: `BadgeButton` with its X. */
function BadgeRemove(props: Omit<BadgeButtonProps, "children">) {
  return (
    <BadgeButton {...props}>
      <X />
    </BadgeButton>
  );
}

export { Badge, BadgeButton, BadgeRemove, badgeVariants, DASHED };
