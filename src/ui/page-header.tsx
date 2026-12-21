import { cn } from "@/ui/utils";

/**
 * The head of every page of the extension: its icon, its name and its
 * version. The popup starts with it, as the app's pages start with their
 * `PageHeader`; the options page's sidebar is headed with it, as the app's
 * sidebar is with its mark and its name, which a sidebar folded to its icons
 * leaves out. Neither rises into place: both are there at once.
 */
export function PageHeader({
  name,
  version,
  where,
}: {
  name: string;
  version: string;
  where: "popup" | "sidebar";
}) {
  const popup = where === "popup";
  return (
    <header className={cn("flex items-center gap-3", popup && "mb-3")}>
      <img
        src="/icon.svg"
        alt=""
        className={cn(
          // The icon's own corners, so that its shadow follows them.
          "shrink-0 rounded-[21%] shadow-float",
          popup ? "size-9" : "size-8",
        )}
      />
      <div className="min-w-0 group-data-[collapsible=icon]:hidden">
        <h1 className="text-base leading-snug font-semibold tracking-tight text-balance text-foreground">
          {name}
        </h1>
        <p className={cn("text-muted-foreground", popup ? "text-xs" : "text-2xs")}>
          Version {version}
        </p>
      </div>
    </header>
  );
}
