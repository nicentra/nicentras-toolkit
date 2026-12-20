import * as React from "react";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { cn } from "@/ui/utils";

/**
 * A labeled text input. Composes shadcn `Label` + `Input` and keeps the old
 * hand-rolled `Field` API (`{ label?, ...inputProps }`) so call sites are
 * unchanged.
 */
function Field({
  label,
  className,
  id,
  ...props
}: React.ComponentProps<typeof Input> & { label?: string }) {
  const generatedId = React.useId();
  const inputId = id ?? generatedId;
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <Label htmlFor={inputId} variant="eyebrow">
          {label}
        </Label>
      )}
      <Input id={inputId} className={cn(className)} {...props} />
    </div>
  );
}

export { Field };
