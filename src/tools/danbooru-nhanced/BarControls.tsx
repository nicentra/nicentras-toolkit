import {
  ArrangeHandle,
  ArrangeSaid,
  LandingLine,
  ShownSwitch,
  useArranging,
  useHandleHelp,
} from "@/ui/arrange";
import { Found } from "@/ui/search";
import { ToolGroup } from "@/ui/tool-group";
import { cn } from "@/ui/utils";
import { movedTo } from "./arranged";
import { TOOLBAR_ITEMS, type ToolbarId, type ToolbarItem } from "./settings";

const known = (id: ToolbarId) => TOOLBAR_ITEMS.find((item) => item.id === id);
const labelOf = (id: ToolbarId) => known(id)?.label ?? id;

/**
 * The filter bar's controls, in the order the bar shows them, each with its
 * handle and its switch: arranged as the app arranges its Dashboard's cards.
 * The page's search finds them as one, by what each is called and says: the
 * order is the whole bar's, and a part of it would be moved among the others
 * unseen.
 */
export function BarControls({
  items,
  onChange,
}: {
  items: readonly ToolbarItem[];
  onChange: (items: ToolbarItem[]) => void;
}) {
  const ids = items.map((item) => item.id);
  const arranging = useArranging({
    ids,
    label: labelOf,
    axis: "y",
    gap: 0,
    onMove: (id, to) => onChange(movedTo(items, ids.indexOf(id), to)),
  });
  const handle = useHandleHelp();
  const words = items.flatMap(({ id }) => {
    const item = known(id);
    return [labelOf(id), item && "hint" in item ? item.hint : undefined];
  });

  return (
    <ToolGroup
      id="filter-bar"
      title="Filter bar"
      blurb="The controls under Danbooru's search, in their order, and which of them it shows. Drag one by its handle, or move it with the arrow keys."
    >
      <Found words={words}>
        <ul
          aria-label="The filter bar's controls"
          className="divide-y divide-line-soft"
        >
          {items.map(({ id, visible }) => {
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
      </Found>
    </ToolGroup>
  );
}
