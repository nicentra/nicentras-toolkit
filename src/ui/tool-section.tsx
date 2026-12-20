import type { LucideIcon } from "lucide-react";
import {
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
} from "react";
import { SECTION_CARD } from "@/ui/section-card";
import { cn } from "@/ui/utils";

/**
 * A tool's section of the options page, or its block of the popup
 * (`compact`): headed as a section of the app's Settings page is, with the
 * tool's icon, its name and what it is about, and below it one card, as a
 * section of that page is drawn on (`SECTION_CARD`). On the options page the
 * card holds the tool's groups and rows (`SettingsGroup`, `SettingsRow`); in
 * the popup, which the app has nothing like, its parts (`ToolPart`), smaller.
 *
 * A section the page's address names by its id (`options.html#danbooru-nhanced`)
 * is gone to once it is `ready`, its rows drawn: the browser looks for it
 * before the page has drawn it, and the page is too short to go there before
 * the rows are in. It is gone to where it will be once it has risen into place
 * (`rise`), not where it is while it rises: until then its transform moves it
 * down, and the page would stop short of its heading.
 */
export function ToolSection({
  id,
  icon: Icon,
  title,
  blurb,
  compact = false,
  index = 0,
  ready = true,
  children,
}: {
  /** The heading's id, which the section is labelled by. */
  id: string;
  icon: LucideIcon;
  title: string;
  /** What the tool is about, under its name. */
  blurb?: ReactNode;
  compact?: boolean;
  /** Its place among the page's sections, for their staggered entrance. */
  index?: number;
  /** Whether its rows are drawn, which may wait for what the tool reads. */
  ready?: boolean;
  children: ReactNode;
}) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const heading = document.getElementById(id);
    if (!ready || location.hash !== `#${id}` || !section.current || !heading) return;
    const rising = new DOMMatrixReadOnly(getComputedStyle(section.current).transform);
    window.scrollTo({
      top: window.scrollY + heading.getBoundingClientRect().top - rising.m42,
    });
  }, [id, ready]);
  return (
    <section
      ref={section}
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
            "grid shrink-0 place-items-center border border-line bg-tint-1 text-brand shadow-float",
            compact ? "size-7 rounded-lg" : "size-10 rounded-xl",
          )}
        >
          <Icon className={compact ? "size-3.5" : "size-[1.15rem]"} />
        </span>
        <div className="min-w-0">
          <h2
            id={id}
            className={cn(
              "font-semibold tracking-tight text-foreground",
              compact ? "text-sm" : "text-lg",
            )}
          >
            {title}
          </h2>
          {blurb && <p className="text-sm text-muted-foreground">{blurb}</p>}
        </div>
      </header>
      <div className={SECTION_CARD}>{children}</div>
    </section>
  );
}

/**
 * A part of a tool's card that is no group of rows: each of the popup's
 * parts, and on the options page a part that holds a problem, or what is
 * said as it comes (a live region).
 *
 * A part with nothing in it takes no room and adds no hairline, so that a
 * live region can be one before anything is said in it: it is pulled up over
 * the hairline above it, and as the card's last part it takes that line past
 * the card's edge, which hides it. (A rule on the part above, by `:has()`,
 * was kept by Firefox after a group came between the two.)
 */
export function ToolPart({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "space-y-3 px-(--part-x) py-(--part-y) empty:-mt-px empty:p-0",
        className,
      )}
      {...props}
    />
  );
}
