import { Search, X } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Spinner } from "@/ui/spinner";
import { cn } from "@/ui/utils";

/**
 * The field in a page's bar that filters what the page shows by what is
 * typed, as the Actors page's and the Tags page's are: a search icon before
 * it, a button that empties it once something is typed, and Escape that
 * empties it and leaves it. What matches is the page's to say; this only
 * holds the text. A site's list and a thread's list (#1009) say what they
 * search in their own words, handed in as `placeholder` and `clear`, and a
 * folder of the Libraries page (#1030) has more at its end: a spinner while
 * it searches, the key that brings the focus here while nothing is typed,
 * and "Deep".
 */
export function FilterField({
  value,
  onChange,
  label,
  placeholder = `${label}…`,
  clear = "Clear the filter",
  ref,
  busy = false,
  hint,
  trailing,
  inputClassName,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  /** What the field is called, "Filter the actors", and its placeholder. */
  label: string;
  /** What it says while it is empty, where that is not its name. */
  placeholder?: string;
  /** What the button that empties it is called. */
  clear?: string;
  /** The field itself, for a page that puts the focus in it. */
  ref?: Ref<HTMLInputElement>;
  /** Whether a spinner stands before its end, while what is typed is looked for. */
  busy?: boolean;
  /** What stands in the place of the button that empties it while nothing is typed. */
  hint?: ReactNode;
  /** What stands at its end, after that button. */
  trailing?: ReactNode;
  /** The field's own classes beside its look: the room at its end where `trailing` needs more. */
  inputClassName?: string;
  /** Its width beside the bar's, where it is not as wide as the room there. */
  className?: string;
}) {
  const end = busy || value || hint || trailing;
  return (
    <div className={cn("relative min-w-48 flex-1 basis-64", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            onChange("");
            e.currentTarget.blur();
          }
        }}
        placeholder={placeholder}
        aria-label={label}
        className={cn("border-transparent bg-tint-2 pr-10 pl-9", inputClassName)}
      />
      {end && (
        <div className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center gap-1">
          {busy && <Spinner className="mr-1 size-3.5 text-brand" />}
          {value ? (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onChange("")}
              aria-label={clear}
            >
              <X className="size-3.5" />
            </Button>
          ) : (
            hint
          )}
          {trailing}
        </div>
      )}
    </div>
  );
}
