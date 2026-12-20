import {
  CircleAlert,
  CircleCheck,
  Info,
  type LucideIcon,
  TriangleAlert,
} from "lucide-react";
import type { HTMLAttributes, ReactNode } from "react";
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
  const place = "mt-[0.2rem] size-3.5 shrink-0";
  if (tone === "busy") {
    return (
      <Spinner aria-hidden="true" className={cn(place, "text-brand", className)} />
    );
  }
  const [Icon, colour] = ICONS[tone];
  return <Icon aria-hidden="true" className={cn(place, colour, className)} />;
}

/**
 * A line that says how something stands, with the icon of its tone: how the
 * connection stands, that a sending is under way, a note about what was
 * typed. The line in which a page says how it stands, and which a screen
 * reader reads out as it changes, is an `<output>` (`as="output"`), which is
 * the role `status`. Any other role is the caller's, so that a page keeps the
 * roles it has.
 */
export function Standing({
  tone,
  as: Line = "p",
  className,
  children,
  ...props
}: {
  tone: Tone;
  as?: "p" | "output";
  children: ReactNode;
} & HTMLAttributes<HTMLElement>) {
  return (
    <Line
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
    </Line>
  );
}

/**
 * What stands in the way of what was asked, as an alert in a box of its tone:
 * the app's `Notice`, whose tones are `danger`, `warn` and, for what is
 * neither, `info`.
 */
export function Problem({
  tone = "danger",
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) {
  const shown = tone === "danger" || tone === "warn" ? tone : "quiet";
  return (
    <p
      role="alert"
      className={cn(
        "flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[0.8rem] leading-relaxed",
        shown === "danger" && "border-destructive/30 bg-destructive/8",
        shown === "warn" && "border-warning/25 bg-warning/[0.07]",
        shown === "quiet" && "border-brand/25 bg-brand/[0.07]",
        className,
      )}
    >
      <ToneIcon tone={shown} className={shown === "quiet" ? "text-brand" : undefined} />
      <span className="min-w-0 text-foreground/90">{children}</span>
    </p>
  );
}
