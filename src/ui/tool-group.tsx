import { ChevronRight } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/ui/collapsible";
import type { Folding } from "@/ui/folded";
import { groupElementId, useOptionsPage } from "@/ui/options-page";
import { DIVIDED_SHOWN, useFound, useSaysProblem, Within } from "@/ui/search";
import { SettingsGroup } from "@/ui/section-card";
import { useToolOfSection } from "@/ui/tool-section";
import { cn } from "@/ui/utils";

/**
 * A group of a tool's page: the app's `SettingsGroup`, with a name of its own
 * among the tool's groups (`id`), which does not change with what it shows.
 * The address goes to it by that name (`options.html#<tool>/<id>`), and one
 * with a heading says itself to the sidebar while it is shown, which lists it
 * under the tool by its heading (or by `label`, where the heading says more,
 * as a list's count). On the options page, one with a heading folds by it
 * (`FoldingGroup`); one without does not.
 *
 * The page's search finds it by its heading and what it is for, and shows
 * all its rows then; else by its rows (`found-rows.tsx`) and the entries of
 * its lists (`Found`), of which it shows those found. While something is
 * typed that none of it holds, it is hidden, unless it says what stands in
 * the way: an alert in it, or what it says of its own (`saying`). Its parts
 * that are no row (what a group does, as "Send sessions"; how it stands) are
 * shown with it.
 */
export function ToolGroup({
  id,
  title,
  label = title,
  blurb,
  saying = false,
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
  /** Whether it says what stands in the way in words that are no alert: how the connection stands. */
  saying?: boolean;
  children: ReactNode;
}) {
  const tool = useToolOfSection();
  const page = useOptionsPage();
  const groups = page?.groups;
  const name = groupElementId(tool, id);
  const element = useRef<HTMLDivElement>(null);
  const alerting = useSaysProblem(element);
  const says = saying || alerting;
  const { searching, holds, shown, scope } = useFound({
    said: [label, blurb],
    saying: says,
  });
  useLayoutEffect(() => {
    if (!groups || !label || !shown || !element.current) return undefined;
    return groups.show({ id, label, element: element.current });
  }, [groups, id, label, shown]);
  const rows = <Within scope={scope}>{children}</Within>;
  return (
    // Gone to below the bar of the page's search, which stays at the top.
    <div
      ref={element}
      id={name}
      hidden={!shown}
      className="scroll-mt-36 md:scroll-mt-24"
    >
      {title && page ? (
        <FoldingGroup
          name={name}
          title={title}
          blurb={blurb}
          folding={page.folding}
          saying={says}
          found={searching && holds}
        >
          {rows}
        </FoldingGroup>
      ) : (
        <SettingsGroup title={title} blurb={blurb}>
          <div className={DIVIDED_SHOWN}>{rows}</div>
        </SettingsGroup>
      )}
    </div>
  );
}

/**
 * A group with a heading, which folds by it to its heading alone, and unfolds
 * again, as the app folds a site of its Settings page: the app's
 * `Collapsible`, its trigger the heading, with a chevron that says which it
 * is. What is folded is kept (`Folding`). A folded group is still drawn, out
 * of sight: the browser's search of the page finds its words and unfolds it
 * (`hiddenUntilFound`). It is shown unfolded, and what is kept stays as it
 * is, while it says what stands in the way, so that the fold hides no
 * problem, and while it holds what is typed into the page's search; its
 * heading then says when it folds again.
 */
function FoldingGroup({
  name,
  title,
  blurb,
  folding,
  saying,
  found,
  children,
}: {
  name: string;
  title: string;
  blurb?: string;
  folding: Folding;
  saying: boolean;
  /** Whether it holds what is typed into the page's search. */
  found: boolean;
  children: ReactNode;
}) {
  const folded = folding.isFolded(name);
  const open = !folded || saying || found;
  const until =
    folded &&
    (saying
      ? "once this is put right"
      : found
        ? "again once the search is emptied"
        : null);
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
            {until && (
              <span className="font-normal tracking-normal text-muted-foreground normal-case">
                · folds {until}
              </span>
            )}
          </CollapsibleTrigger>
        }
        blurb={open ? blurb : undefined}
      >
        <CollapsibleContent hiddenUntilFound className={DIVIDED_SHOWN}>
          {children}
        </CollapsibleContent>
      </SettingsGroup>
    </Collapsible>
  );
}
