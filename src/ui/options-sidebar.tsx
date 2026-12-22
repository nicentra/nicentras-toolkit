// The options page's sidebar, drawn as the app draws its own
// (`components/app-sidebar.tsx` of Media Toolkit): the extension's head, an
// entry for each tool, and under the tool shown its groups, as the app lists
// its Settings page's sections under "Settings" (#317 there).
import { type MouseEvent, type RefObject, useEffect, useRef } from "react";
import {
  type Address,
  hashOf,
  type OptionsPage,
  useGroupOnScreen,
  useShownGroups,
} from "@/ui/options-page";
import { PageHeader } from "@/ui/page-header";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarTrigger,
  useSidebar,
} from "@/ui/sidebar";
import type { Tool } from "@/ui/tool-section";
import { cn, tw } from "@/ui/utils";

/** What every entry of the sidebar looks like: the app's `ENTRY`. */
const ENTRY = tw`h-10 gap-3 rounded-xl px-3 text-sm text-sidebar-foreground/80 [&_svg]:size-[1.1rem]`;

/**
 * Whether a click on a link is a plain one, which the page follows itself: a
 * click with a key held, or with another button, is the browser's (a new tab,
 * a new window).
 */
const plain = (event: MouseEvent) =>
  event.button === 0 &&
  !event.ctrlKey &&
  !event.metaKey &&
  !event.shiftKey &&
  !event.altKey;

/**
 * Follow a link of the sidebar on the page. In a narrow window the sidebar is
 * a sheet over the page, which is closed first: what was chosen is behind it.
 */
function useFollow(page: OptionsPage) {
  const { isMobile, setOpenMobile } = useSidebar();
  return (to: Address) => (event: MouseEvent) => {
    if (!plain(event)) return;
    event.preventDefault();
    if (isMobile) setOpenMobile(false);
    page.go(to);
  };
}

/**
 * The sidebar: the extension's icon, name and version, as the app's head its
 * sidebar; the tools, the one shown marked as the app marks the page one is
 * on, with its groups under it; and at its foot what folds it to its icons.
 * Each entry is a link to its page or its group, which takes the address's
 * place, as the app's links to its Settings page's sections do.
 */
export function OptionsSidebar({
  name,
  version,
  tools,
  page,
}: {
  name: string;
  version: string;
  tools: readonly Tool[];
  page: OptionsPage;
}) {
  const follow = useFollow(page);
  return (
    <Sidebar variant="floating" collapsible="icon">
      <SidebarHeader className="p-3 group-data-[collapsible=icon]:p-2">
        <PageHeader name={name} version={version} where="sidebar" />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup className="gap-1 px-2 pt-2">
          <SidebarGroupLabel
            id="options-tools"
            className="px-3 text-2xs tracking-wider text-muted-foreground/70 uppercase"
          >
            Tools
          </SidebarGroupLabel>
          <nav aria-labelledby="options-tools">
            <SidebarMenu className="gap-1">
              {tools.map((tool) => {
                const here = tool.id === page.tool;
                return (
                  <SidebarMenuItem key={tool.id}>
                    <SidebarMenuButton
                      isActive={here}
                      tooltip={tool.title}
                      // oxlint-disable-next-line jsx-a11y/control-has-associated-label -- the button draws the tool's icon and name into it
                      render={<a href={hashOf({ tool: tool.id, group: null })} />}
                      aria-current={here ? "page" : undefined}
                      onClick={follow({ tool: tool.id, group: null })}
                      className={cn(
                        ENTRY,
                        "relative transition-colors before:absolute before:top-1/2 before:left-0 before:h-5 before:w-[3px] before:-translate-y-1/2 before:rounded-full before:bg-brand before:opacity-0 before:transition-opacity group-data-[collapsible=icon]:before:hidden data-active:bg-tint-3 data-active:text-foreground data-active:shadow-lit-edge data-active:before:opacity-100",
                      )}
                    >
                      <tool.icon
                        className={cn("transition-colors", here && "text-brand")}
                      />
                      <span>{tool.title}</span>
                    </SidebarMenuButton>
                    {here && <ToolGroups tool={tool} page={page} follow={follow} />}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-2 p-2">
        <div className="flex items-center justify-between gap-2 px-1 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <span className="text-3xs text-muted-foreground/60 group-data-[collapsible=icon]:hidden">
            Ctrl B to collapse
          </span>
          <SidebarTrigger />
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}

/**
 * Scroll the sidebar's entries, where they do not all fit, just far enough
 * that the link of the group on screen is in sight, and only when that group
 * changes: the app's `useCurrentInSight`.
 */
function useCurrentInSight(
  list: RefObject<HTMLUListElement | null>,
  current: string | null,
) {
  useEffect(() => {
    if (!current) return;
    const link = list.current?.querySelector('[aria-current="location"]');
    const scroller = link?.closest<HTMLElement>('[data-sidebar="content"]');
    if (!link || !scroller) return;
    const box = link.getBoundingClientRect();
    const room = scroller.getBoundingClientRect();
    if (box.bottom > room.bottom) scroller.scrollTop += box.bottom - room.bottom;
    else if (box.top < room.top) scroller.scrollTop -= room.top - box.top;
  }, [list, current]);
}

/**
 * The groups of the tool shown, with the one on screen marked, as the app
 * marks the section of its Settings page on screen: the mark the tools have
 * for the page one is on, a bar in the brand's colour on the list's line,
 * and the link under the pointer the plain highlight, so that the two are
 * never taken for each other.
 */
function ToolGroups({
  tool,
  page,
  follow,
}: {
  tool: Tool;
  page: OptionsPage;
  follow: (to: Address) => (event: MouseEvent) => void;
}) {
  const groups = useShownGroups(page.groups);
  const current = useGroupOnScreen(groups);
  const list = useRef<HTMLUListElement>(null);
  useCurrentInSight(list, current);
  if (groups.length === 0) return null;
  return (
    <SidebarMenuSub ref={list} aria-label={`Groups of ${tool.title}`} className="mt-1">
      {groups.map((group) => {
        const here = group.id === current;
        const to = { tool: tool.id, group: group.id };
        return (
          <SidebarMenuSubItem key={group.id}>
            {here && (
              <span
                aria-hidden
                data-current-mark
                className="absolute top-1/2 -left-3 h-4 w-[3px] -translate-y-1/2 rounded-full bg-brand"
              />
            )}
            <SidebarMenuSubButton
              isActive={here}
              aria-current={here ? "location" : undefined}
              href={hashOf(to)}
              onClick={follow(to)}
              className="text-xs-plus text-sidebar-foreground/70 data-active:bg-transparent data-active:font-medium data-active:text-foreground data-active:hover:bg-sidebar-accent"
            >
              <span className="truncate">{group.label}</span>
            </SidebarMenuSubButton>
          </SidebarMenuSubItem>
        );
      })}
    </SidebarMenuSub>
  );
}
