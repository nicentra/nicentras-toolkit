import { type ReactNode, useLayoutEffect, useRef } from "react";
import { groupElementId, useOptionsPage } from "@/ui/options-page";
import { SettingsGroup } from "@/ui/section-card";
import { useToolOfSection } from "@/ui/tool-section";

/**
 * A group of a tool's page: the app's `SettingsGroup`, with a name of its own
 * among the tool's groups (`id`), which does not change with what it shows.
 * The address goes to it by that name (`options.html#<tool>/<id>`), and one
 * with a heading says itself to the sidebar while it is drawn, which lists it
 * under the tool by its heading (or by `label`, where the heading says more,
 * as a list's count).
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
  const groups = useOptionsPage()?.groups;
  const element = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!groups || !label || !element.current) return undefined;
    return groups.show({ id, label, element: element.current });
  }, [groups, id, label]);
  return (
    <div ref={element} id={groupElementId(tool, id)} className="scroll-mt-6">
      <SettingsGroup title={title} blurb={blurb}>
        {children}
      </SettingsGroup>
    </div>
  );
}
