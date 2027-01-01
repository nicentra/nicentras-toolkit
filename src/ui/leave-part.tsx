import type { ReactNode } from "react";
import { Button } from "@/ui/button";
import { Problem } from "@/ui/standing";
import { ToolPart } from "@/ui/tool-section";
import type { Leave } from "@/ui/use-leave";

/**
 * What a tool's page says where Firefox does not let the extension into a site
 * of the tool's, and the button that has Firefox ask for it. `children` say
 * which site it is and what is not there for it.
 */
export function LeavePart({
  leave: { missing, ask },
  button,
  children,
}: {
  leave: Leave;
  /** What the button says: "Allow it on pixiv". */
  button: string;
  children: ReactNode;
}) {
  if (!missing?.length) return null;
  return (
    <ToolPart>
      <Problem tone="warn">
        {children} Firefox does not ask by itself where an update brings a site, and a
        site can be taken away in the extension's permissions. Pages that are open
        already need a reload once it is allowed.
      </Problem>
      <Button size="sm" onClick={ask}>
        {button}
      </Button>
    </ToolPart>
  );
}
