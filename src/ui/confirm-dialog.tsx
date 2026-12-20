import { type ComponentType, type ReactNode, useRef } from "react";
import { Button } from "@/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/ui/dialog";

/**
 * A question before something is done (#1033): a title that asks, what
 * doing it costs, Cancel and the one action with its icon. While `busy`
 * (the action under way) both buttons are off and the dialog stays open,
 * to Escape and a click beside it as well. The focus starts where Base UI
 * puts it, on Cancel, or on the action where `initialFocus` says so.
 */
function ConfirmDialog({
  open = true,
  title,
  children,
  action,
  icon: Icon,
  variant = "default",
  busy = false,
  initialFocus,
  onCancel,
  onConfirm,
}: {
  /** Whether it is open, for a question that stays mounted; open by default. */
  open?: boolean;
  title: ReactNode;
  /** What doing it costs, as the dialog's description. */
  children: ReactNode;
  /** What the button that does it says. */
  action: ReactNode;
  /** The action's icon: a `lucide-react` icon, or a `Spinner` while it is under way. */
  icon: ComponentType<{ className?: string }>;
  /** The action's look: `destructive` for what cannot be had back. */
  variant?: "default" | "destructive";
  busy?: boolean;
  /** Where the focus starts: on the action, rather than on Cancel. */
  initialFocus?: "action";
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const confirm = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(opened) => {
        if (!opened && !busy) onCancel();
      }}
    >
      <DialogContent
        initialFocus={initialFocus === "action" ? confirm : undefined}
        className="sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{children}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button ref={confirm} variant={variant} onClick={onConfirm} disabled={busy}>
            <Icon />
            {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { ConfirmDialog };
