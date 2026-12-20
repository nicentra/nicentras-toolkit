import type * as React from "react";

import { FIELD_BOX, TYPED_BOX } from "@/ui/input";
import { cn } from "@/ui/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        FIELD_BOX,
        TYPED_BOX,
        "flex field-sizing-content min-h-16 w-full min-w-0 px-3 py-2",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
