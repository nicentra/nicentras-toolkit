import type { LucideIcon } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
} from "react";
import { groupElementId, scrollPageTo, useOptionsPage } from "@/ui/options-page";
import { SECTION_CARD } from "@/ui/section-card";
import { cn } from "@/ui/utils";

/**
 * A tool, as the extension's pages name it: its entry in the options page's
 * sidebar, the head of its page there, and the head of its block in the
 * popup. Each tool says it once, in its own folder (`tool.ts`).
 */
export type Tool = {
  /**
   * Its name in an address: its page's (`options.html#danbooru-nhanced`),
   * and the start of each of its groups' (`#danbooru-nhanced/saved-searches`).
   */
  id: string;
  icon: LucideIcon;
  /** Its name, as the owner reads it. */
  title: string;
  /** What it is about, under its name on its page. */
  blurb: string;
};

/** The tool whose section a part is drawn in, for its groups' ids. */
const ToolOfSection = createContext<string | null>(null);

/** The id of the tool whose section this is drawn in. */
export function useToolOfSection(): string {
  const tool = useContext(ToolOfSection);
  if (tool === null) throw new Error("A tool's group is drawn in its ToolSection.");
  return tool;
}

/**
 * A tool's page of the options page, or its block of the popup (`compact`):
 * headed as a section of the app's Settings page is, with the tool's icon,
 * its name and, on its page, what it is about; and below it one card, as a
 * section of that page is drawn on (`SECTION_CARD`). On the options page the
 * card holds the tool's groups and rows (`ToolGroup`, `SettingsRow`); in the
 * popup, which the app has nothing like, its parts (`ToolPart`), smaller.
 *
 * On the options page it goes where the address says, as the address changes:
 * to the top of the page, or to the group it names (`#<tool>/<group>`) once
 * the section is `ready`, its rows drawn, as the page is too short to go
 * there before they are in, and the group is unfolded where it is folded:
 * it is gone to to be seen. The page is gone to at once where it is arrived
 * at, and smoothly where a link is followed on it. A group is gone to where
 * it will be once the page has risen into place (`rise`), not where it is
 * while it rises: until then its transform moves it down, and the window
 * would stop short of the group.
 */
export function ToolSection({
  tool,
  compact = false,
  ready = true,
  children,
}: {
  tool: Tool;
  compact?: boolean;
  /** Whether its rows are drawn, which may wait for what the tool reads. */
  ready?: boolean;
  children: ReactNode;
}) {
  const { id, icon: Icon, title, blurb } = tool;
  const headingId = `${id}-title`;
  const section = useRef<HTMLElement>(null);
  const page = useOptionsPage();
  const visit = page?.visit;
  const group = page?.group ?? null;
  const folding = page?.folding;
  // The move last gone after, and whether the page was here before it.
  const gone = useRef<number | null>(null);
  useEffect(() => {
    if (compact || visit === undefined || gone.current === visit) return;
    const arrived = gone.current !== null;
    if (!group) {
      gone.current = visit;
      // Where the page was opened at the tool alone, it is where the browser put it.
      if (visit > 0) scrollPageTo(() => 0, arrived);
      return;
    }
    if (!ready) return;
    gone.current = visit;
    folding?.fold(groupElementId(id, group), false);
    const target = document.getElementById(groupElementId(id, group));
    const rising = section.current;
    if (!target || !rising) return;
    scrollPageTo(() => {
      const moved = new DOMMatrixReadOnly(getComputedStyle(rising).transform).m42;
      const margin = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      return window.scrollY + target.getBoundingClientRect().top - moved - margin;
    }, arrived);
  }, [compact, visit, group, ready, id, folding]);
  return (
    <ToolOfSection value={id}>
      <section
        ref={section}
        aria-labelledby={headingId}
        className={cn(
          compact
            ? "[--part-x:--spacing(4)] [--part-y:--spacing(3.5)]"
            : "rise [--part-x:--spacing(5)] [--part-y:--spacing(4)]",
        )}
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
              id={headingId}
              className={cn(
                "font-semibold tracking-tight text-foreground",
                compact ? "text-sm" : "text-lg",
              )}
            >
              {title}
            </h2>
            {!compact && <p className="text-sm text-muted-foreground">{blurb}</p>}
          </div>
        </header>
        <div className={SECTION_CARD}>{children}</div>
      </section>
    </ToolOfSection>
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
