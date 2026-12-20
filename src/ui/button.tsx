import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/ui/utils";

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all duration-200 outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 not-aria-[haspopup]:active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/30 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // The main action of a dialog, a bar or a page, in one look (#1045):
        // the gradient with its glow.
        default:
          "bg-linear-to-b from-[color-mix(in_oklab,var(--primary),white_16%)] to-primary text-primary-foreground shadow-[inset_0_1px_0_0_oklch(1_0_0/0.3),0_10px_28px_-10px_var(--primary)] hover:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.35),0_14px_36px_-8px_var(--primary)] hover:brightness-110",
        outline:
          "border-line bg-tint-1 text-foreground hover:border-line-strong hover:bg-tint-3 aria-expanded:border-line-strong aria-expanded:bg-tint-3 data-pressed:border-brand/40 data-pressed:bg-brand/15 data-pressed:text-brand",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-accent aria-expanded:bg-accent",
        ghost:
          "text-muted-foreground hover:bg-tint-2 hover:text-foreground aria-expanded:bg-tint-2 aria-expanded:text-foreground",
        destructive:
          "bg-destructive/15 text-destructive hover:bg-destructive/25 focus-visible:border-destructive/40 focus-visible:ring-destructive/30",
        link: "text-brand underline-offset-4 hover:underline",
        // App variants.
        subtle:
          "border-line bg-tint-2 text-foreground shadow-lit-edge-faint hover:border-line-strong hover:bg-tint-3",
        danger: "text-destructive/85 hover:bg-destructive/12 hover:text-destructive",
      },
      size: {
        default:
          "h-9 gap-1.5 px-3.5 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5",
        xs: "h-6 gap-1 rounded-md px-2 text-xs [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 rounded-lg px-2.5 text-xs-plus [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-10 gap-2 px-4.5",
        icon: "size-9",
        "icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8 rounded-lg",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
