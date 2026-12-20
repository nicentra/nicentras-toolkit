// Of Media Toolkit's `src/frontend/src/components/settings/controls.tsx`, what
// the extension's pages use, as the app has it: `BrowserChips` is the app's
// own.
/**
 * The small controls the Settings page builds its rows from wherever they
 * are needed: a switch that says "On" or "Off", a button that takes
 * something out, and the browsers to start from.
 */
import { Trash2, X } from "lucide-react";
import { Button } from "@/ui/button";
import { Switch } from "@/ui/switch";
import { Tip } from "@/ui/tip";
import { cn } from "@/ui/utils";

/** A switch, and "On" or "Off" beside it. */
export function OnOff({
  id,
  on,
  onChange,
  disabled,
}: {
  id?: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex h-9 items-center gap-2.5">
      <Switch id={id} checked={on} onCheckedChange={onChange} disabled={disabled} />
      <span className={cn("text-sm", on ? "text-foreground" : "text-muted-foreground")}>
        {on ? "On" : "Off"}
      </span>
    </div>
  );
}

/**
 * A button of an icon alone that takes something out: a bin in the colour
 * of danger, or, `quiet`, a cross for a row of a form or a message that is
 * only dismissed.
 */
export function RemoveButton({
  label,
  tip,
  onClick,
  disabled,
  quiet = false,
}: {
  /** What it does, for whoever cannot see the icon: "Remove Music". */
  label: string;
  tip: string;
  onClick: () => void;
  disabled?: boolean;
  quiet?: boolean;
}) {
  return (
    <Tip label={tip}>
      <Button
        variant={quiet ? "ghost" : "danger"}
        size="icon-sm"
        disabled={disabled}
        aria-label={label}
        onClick={onClick}
      >
        {quiet ? <X /> : <Trash2 />}
      </Button>
    </Tip>
  );
}
