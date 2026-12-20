import type { LucideIcon } from "lucide-react";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { cn } from "@/ui/utils";

/**
 * A tool's section of the options page, or its block of the popup
 * (`compact`): the tool's name as its heading, headed as a section of the
 * app's Settings page is, and a panel of its parts below it.
 */
export function ToolSection({
  id,
  icon: Icon,
  title,
  compact = false,
  index = 0,
  children,
}: {
  /** The heading's id, which the section is labelled by. */
  id: string;
  icon: LucideIcon;
  title: string;
  compact?: boolean;
  /** Its place among the page's sections, for their staggered entrance. */
  index?: number;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        compact
          ? "[--part-x:--spacing(4)] [--part-y:--spacing(3.5)]"
          : "rise [--part-x:--spacing(5)] [--part-y:--spacing(4)]",
      )}
      style={{ "--i": index + 1 } as CSSProperties}
    >
      <header
        className={cn(
          "flex items-center",
          compact ? "mb-2.5 gap-2.5" : "mb-3.5 gap-3.5",
        )}
      >
        <span
          className={cn(
            "grid shrink-0 place-items-center border border-white/10 bg-white/4 text-brand shadow-float",
            compact ? "size-7 rounded-lg" : "size-10 rounded-xl",
          )}
        >
          <Icon className={compact ? "size-3.5" : "size-[1.15rem]"} />
        </span>
        <h2
          id={id}
          className={cn(
            "font-semibold tracking-tight text-foreground",
            compact ? "text-sm" : "text-lg",
          )}
        >
          {title}
        </h2>
      </header>
      <div className="overflow-hidden rounded-2xl surface">{children}</div>
    </section>
  );
}

/**
 * One part of a tool's panel, with a hairline above it but for the first. A
 * part with nothing in it takes no room and draws no line, so that a live
 * region can be one before anything is said in it.
 */
export function ToolPart({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "space-y-3 border-t border-white/[0.07] px-(--part-x) py-(--part-y) first:border-t-0 empty:border-t-0 empty:p-0",
        className,
      )}
      {...props}
    />
  );
}

/** The heading of a list within a part, as the app's Settings page heads one. */
export function PartHeading({ className, children, ...props }: ComponentProps<"h3">) {
  return (
    <h3
      className={cn(
        "text-[0.7rem] font-medium tracking-wider text-muted-foreground uppercase",
        className,
      )}
      {...props}
    >
      {children}
    </h3>
  );
}
