import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/ui/utils";

/** Where there is more than is in sight: above it, below it, or both. */
export interface Edges {
  above: boolean;
  below: boolean;
}

/** How deep an edge fades at most, in pixels: the `scroll-py-7` below. */
const DEEPEST = 28;

/**
 * Whether `scroller` has more above and below what it shows, and how deep
 * each of its edges fades for it (`--fade-above`, `--fade-below`). Asked
 * again as it is scrolled, and as it or what it holds (`content`) changes
 * size.
 */
function useEdges(
  scroller: RefObject<HTMLElement | null>,
  content: RefObject<HTMLElement | null>,
): Edges {
  const [edges, setEdges] = useState<Edges>({ above: false, below: false });
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const look = () => {
      const { scrollTop, scrollHeight, clientHeight } = element;
      const over = Math.max(scrollTop, 0);
      const under = Math.max(scrollHeight - clientHeight - scrollTop, 0);
      // An edge fades no deeper than there is more beyond it: a field that
      // stands a few pixels from the end is not dimmed for those.
      element.style.setProperty("--fade-above", `${Math.min(over, DEEPEST)}px`);
      element.style.setProperty("--fade-below", `${Math.min(under, DEEPEST)}px`);
      // A pixel's worth of rounding is no more to scroll to.
      const above = over > 1;
      const below = under > 1;
      setEdges((now) =>
        now.above === above && now.below === below ? now : { above, below },
      );
    };
    look();
    element.addEventListener("scroll", look, { passive: true });
    const sizes =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(look);
    sizes?.observe(element);
    if (content.current) sizes?.observe(content.current);
    return () => {
      element.removeEventListener("scroll", look);
      sizes?.disconnect();
    };
  }, [scroller, content]);
  return edges;
}

/**
 * Room that scrolls up and down, whose edge fades where there is more in
 * that direction instead of cutting a line in half. The fade is a mask, so
 * it fades to whatever is behind, in any colour. It is no deeper than
 * there is more beyond the edge, and what takes the focus is scrolled clear
 * of it (the scroll padding), so that a field is never typed in dimmed.
 * Props go to the element that scrolls; `contentClassName` lays out what it
 * holds.
 */
function ScrollArea({
  className,
  contentClassName,
  children,
  ref,
  ...props
}: React.ComponentProps<"div"> & { contentClassName?: string }) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const { above, below } = useEdges(scroller, content);
  return (
    <div
      ref={(element) => {
        scroller.current = element;
        if (typeof ref === "function") ref(element);
        else if (ref) ref.current = element;
      }}
      data-slot="scroll-area"
      data-above={above || undefined}
      data-below={below || undefined}
      className={cn(
        "scroll-py-7 scrollbar-thin overflow-y-auto overscroll-contain mask-[linear-gradient(to_bottom,transparent,#000_var(--fade-above),#000_calc(100%-var(--fade-below)),transparent)] [--fade-above:0px] [--fade-below:0px]",
        className,
      )}
      {...props}
    >
      <div ref={content} className={contentClassName}>
        {children}
      </div>
    </div>
  );
}

export { ScrollArea };
