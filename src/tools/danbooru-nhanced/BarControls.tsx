import {
  ArrangeHandle,
  ArrangeSaid,
  LandingLine,
  ShownSwitch,
  useArranging,
  useHandleHelp,
} from "@/ui/arrange";
import { SettingsGroup } from "@/ui/section-card";
import { cn } from "@/ui/utils";
import { isListed, LISTED_ITEMS, movedAmong } from "./arranged";
import type { ToolbarId, ToolbarItem } from "./settings";

const known = (id: ToolbarId) => LISTED_ITEMS.find((item) => item.id === id);
const labelOf = (id: ToolbarId) => known(id)?.label ?? id;

/**
 * The filter bar's controls, in the order the bar shows them, each with its
 * handle and its switch: arranged as the app arranges its Dashboard's cards.
 * A control the page does not list keeps its place in the bar (`movedAmong`).
 */
export function BarControls({
  items,
  onChange,
}: {
  items: readonly ToolbarItem[];
  onChange: (items: ToolbarItem[]) => void;
}) {
  const listed = items.filter((item) => isListed(item.id));
  const ids = listed.map((item) => item.id);
  const arranging = useArranging({
    ids,
    label: labelOf,
    axis: "y",
    gap: 0,
    onMove: (id, to) =>
      onChange(movedAmong(items, (item) => isListed(item.id), ids.indexOf(id), to)),
  });
  const handle = useHandleHelp();

  return (
    <SettingsGroup
      title="Filter bar"
      blurb="The controls under Danbooru's search, in their order, and which of them it shows. Drag one by its handle, or move it with the arrow keys."
    >
      <div>
        <ul
          aria-label="The filter bar's controls"
          className="divide-y divide-line-soft"
        >
          {listed.map(({ id, visible }) => {
            const item = known(id);
            const hint = item && "hint" in item ? item.hint : undefined;
            return (
              <li
                key={id}
                ref={arranging.itemRef(id)}
                style={arranging.itemStyle(id)}
                className={cn(
                  "relative flex items-center gap-3 px-5 py-2.5",
                  arranging.lifted === id && "rounded-xl bg-popover shadow-float-lg",
                )}
              >
                <ArrangeHandle
                  label={labelOf(id)}
                  describedBy={handle.id}
                  {...arranging.handleProps(id)}
                />
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      "text-sm",
                      visible ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {labelOf(id)}
                  </p>
                  {hint && <p className="text-xs-plus text-muted-foreground">{hint}</p>}
                </div>
                <ShownSwitch
                  label={labelOf(id)}
                  shown={visible}
                  onChange={(shown) =>
                    onChange(
                      items.map((item) =>
                        item.id === id ? { ...item, visible: shown } : item,
                      ),
                    )
                  }
                />
              </li>
            );
          })}
        </ul>
        {handle.help}
        <LandingLine at={arranging.line} />
        <ArrangeSaid said={arranging.said} />
      </div>
    </SettingsGroup>
  );
}
