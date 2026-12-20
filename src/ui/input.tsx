import { Input as InputPrimitive } from "@base-ui/react/input";
import type * as React from "react";

import { cn, tw } from "@/ui/utils";

/**
 * A field's box, which `Input`, `Textarea`, `SelectTrigger` and the actor
 * field are drawn in: its frame, its ground and its letters, at rest and
 * pointed at. How it shows the focus, a refusal and being off is each
 * one's own, as what takes the focus differs.
 */
export const FIELD_BOX = tw`rounded-lg border border-input bg-tint-1 text-sm hover:border-line-strong`;

/** How a box that is typed in shows the focus, a refusal and being off. */
export const TYPED_BOX = tw`transition-[border-color,box-shadow,background-color] duration-200 outline-none placeholder:text-muted-foreground/55 focus-visible:border-ring focus-visible:bg-tint-2 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/25`;

/**
 * A field's height and letters by its size: a small one is as high as a
 * small `Button`, with its letters.
 */
export const FIELD_SIZES = {
  default: tw`h-9`,
  sm: tw`h-8 text-xs-plus`,
} as const;

export type FieldSize = keyof typeof FIELD_SIZES;

function Input({
  className,
  type,
  size = "default",
  ...props
}: Omit<React.ComponentProps<"input">, "size"> & { size?: FieldSize }) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        FIELD_BOX,
        TYPED_BOX,
        FIELD_SIZES[size],
        "w-full min-w-0 px-3 py-1 file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
