import {
  CircleAlert,
  CircleCheck,
  Info,
  type LucideIcon,
  TriangleAlert,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Spinner } from "@/ui/spinner";
import { cn } from "@/ui/utils";

/**
 * How something stands, in the app's status colours: done and well (`ok`),
 * something to see to (`warn`), something wrong (`danger`), nothing to say
 * either way (`quiet`), or still being asked (`busy`).
 */
export type Tone = "ok" | "warn" | "danger" | "quiet" | "busy";

const ICONS: Record<Exclude<Tone, "busy">, [LucideIcon, string]> = {
  ok: [CircleCheck, "text-success"],
  warn: [TriangleAlert, "text-warning"],
  danger: [CircleAlert, "text-destructive"],
  quiet: [Info, "text-muted-foreground"],
};

/** The icon of a tone. It says nothing to a screen reader: the words do. */
export function ToneIcon({ tone, className }: { tone: Tone; className?: string }) {
  const classes = cn("mt-[0.2rem] size-3.5 shrink-0", className);
  if (tone === "busy") {
    return <Spinner aria-hidden="true" className={cn(classes, "text-brand")} />;
  }
  const [Icon, colour] = ICONS[tone];
  return <Icon aria-hidden="true" className={cn(classes, colour)} />;
}

/**
 * A line that says how something stands, with the icon of its tone: how the
 * connection stands, that a sending is under way, a note about what was
 * typed. Its role is the caller's, so that a page keeps the roles it has.
 */
export function Standing({
  tone,
  className,
  children,
  ...props
}: { tone: Tone; children: ReactNode } & ComponentProps<"p">) {
  return (
    <p
      className={cn(
        "flex items-start gap-2 text-[0.8rem] leading-relaxed",
        tone === "quiet" || tone === "busy"
          ? "text-muted-foreground"
          : "text-foreground",
        className,
      )}
      {...props}
    >
      {/* A line that says nothing yet shows no icon either. */}
      {children !== "" && <ToneIcon tone={tone} />}
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/**
 * What stands in the way of what was asked, as an alert: the app's `Notice`
 * in its danger tone.
 */
export function Problem({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <p
      role="alert"
      className={cn(
        "flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/[0.08] px-3.5 py-2.5 text-[0.8rem] leading-relaxed",
        className,
      )}
    >
      <ToneIcon tone="danger" />
      <span className="min-w-0 text-foreground/90">{children}</span>
    </p>
  );
}
