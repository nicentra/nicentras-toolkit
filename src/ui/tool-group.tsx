import { ChevronRight } from "lucide-react";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/ui/collapsible";
import type { Folding } from "@/ui/folded";
import { groupElementId, useOptionsPage } from "@/ui/options-page";
import { SettingsGroup } from "@/ui/section-card";
import { useToolOfSection } from "@/ui/tool-section";
import { cn } from "@/ui/utils";

/**
 * A group of a tool's page: the app's `SettingsGroup`, with a name of its own
 * among the tool's groups (`id`), which does not change with what it shows.
 * The address goes to it by that name (`options.html#<tool>/<id>`), and one
 * with a heading says itself to the sidebar while it is drawn, which lists it
 * under the tool by its heading (or by `label`, where the heading says more,
 * as a list's count). On the options page, one with a heading folds by it
 * (`FoldingGroup`); one without does not.
 */
export function ToolGroup({
  id,
  title,
  label = title,
  blurb,
  children,
}: {
  /** Its name among the tool's groups: `saved-searches`. */
  id: string;
  /** Its heading; none for a group the sidebar does not list. */
  title?: string;
  /** What the sidebar calls it, where that is not its heading. */
  label?: string;
  /** What the group is for, under its heading. */
  blurb?: string;
  children: ReactNode;
}) {
  const tool = useToolOfSection();
  const page = useOptionsPage();
  const groups = page?.groups;
  const name = groupElementId(tool, id);
  const element = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!groups || !label || !element.current) return undefined;
    return groups.show({ id, label, element: element.current });
  }, [groups, id, label]);
  return (
    <div ref={element} id={name} className="scroll-mt-6">
      {title && page ? (
        <FoldingGroup name={name} title={title} blurb={blurb} folding={page.folding}>
          {children}
        </FoldingGroup>
      ) : (
        <SettingsGroup title={title} blurb={blurb}>
          {children}
        </SettingsGroup>
      )}
    </div>
  );
}

/**
 * Whether what is drawn in `panel` says what stands in the way: an alert, as
 * every problem and every refused value on the extension's pages is
 * (`Problem`, `FieldReason`), which draws nothing where there is nothing to say.
 */
function useSaysProblem(panel: RefObject<HTMLElement | null>): boolean {
  const subscribe = useCallback(
    (heard: () => void) => {
      const watched = panel.current;
      if (!watched) return () => undefined;
      const watching = new MutationObserver(heard);
      watching.observe(watched, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["role"],
      });
      return () => watching.disconnect();
    },
    [panel],
  );
  return useSyncExternalStore(
    subscribe,
    () => panel.current?.querySelector('[role="alert"]') != null,
  );
}

/**
 * A group with a heading, which folds by it to its heading alone, and unfolds
 * again, as the app folds a site of its Settings page: the app's
 * `Collapsible`, its trigger the heading, with a chevron that says which it
 * is. What is folded is kept (`Folding`). A folded group is still drawn, out
 * of sight: the browser's search of the page finds its words and unfolds it
 * (`hiddenUntilFound`), and while a row of it says what stands in the way it
 * is shown unfolded, so that the fold hides no problem. Folded again then, it
 * folds once that is put right, and its heading says so.
 */
function FoldingGroup({
  name,
  title,
  blurb,
  folding,
  children,
}: {
  name: string;
  title: string;
  blurb?: string;
  folding: Folding;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const folded = folding.isFolded(name);
  const saying = useSaysProblem(panel);
  const open = !folded || saying;
  return (
    <Collapsible open={open} onOpenChange={(next) => folding.fold(name, !next)}>
      <SettingsGroup
        title={
          <CollapsibleTrigger className="flex w-full items-center gap-1.5 rounded-sm text-left uppercase transition-colors outline-none not-data-panel-open:mb-4 hover:text-brand focus-visible:ring-3 focus-visible:ring-ring/50">
            <ChevronRight
              aria-hidden
              className={cn(
                "size-3.5 shrink-0 text-muted-foreground transition-transform",
                open && "rotate-90",
              )}
            />
            {title}
            {folded && saying && (
              <span className="font-normal tracking-normal text-muted-foreground normal-case">
                · folds once this is put right
              </span>
            )}
          </CollapsibleTrigger>
        }
        blurb={open ? blurb : undefined}
      >
        <CollapsibleContent
          ref={panel}
          hiddenUntilFound
          className="divide-y divide-line-soft"
        >
          {children}
        </CollapsibleContent>
      </SettingsGroup>
    </Collapsible>
  );
}
