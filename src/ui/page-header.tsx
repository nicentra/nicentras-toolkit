import { cn } from "@/ui/utils";

/**
 * The head of every page of the extension: its icon, its name and its
 * version, as the app's pages start with their `PageHeader`. The popup's is
 * smaller (`compact`), and does not rise into place: it is there at once.
 */
export function PageHeader({
  name,
  version,
  compact = false,
}: {
  name: string;
  version: string;
  compact?: boolean;
}) {
  return (
    <header
      className={cn("flex items-center", compact ? "mb-3 gap-3" : "rise mb-8 gap-4")}
    >
      <img
        src="/icon.svg"
        alt=""
        className={cn(
          // The icon's own corners, so that its shadow follows them.
          "shrink-0 rounded-[21%] shadow-float",
          compact ? "size-9" : "size-12",
        )}
      />
      <div className="min-w-0">
        <h1
          className={cn(
            "font-semibold tracking-tight text-balance text-foreground",
            compact ? "text-base leading-snug" : "text-2xl leading-tight",
          )}
        >
          {name}
        </h1>
        <p className={cn("text-muted-foreground", compact ? "text-xs" : "text-sm")}>
          Version {version}
        </p>
      </div>
    </header>
  );
}
