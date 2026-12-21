import { type ComponentType, type CSSProperties, useMemo, useState } from "react";
import { browser } from "wxt/browser";
import { useFolding } from "@/ui/folded";
import { OptionsPageContext, shownGroups, useAddress } from "@/ui/options-page";
import { OptionsSidebar } from "@/ui/options-sidebar";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/ui/sidebar";
import type { Tool } from "@/ui/tool-section";

/** A tool's page of the options page: what names the tool, and its section. */
export type ToolPage = { tool: Tool; Section: ComponentType };

/** The sidebar's width, as the app has it (`SIDEBAR_SIZE` of its `App.tsx`). */
const SIDEBAR_SIZE = { "--sidebar-width": "15rem" } as CSSProperties;

/**
 * The options page: a page for each tool, the one the address names
 * (`options.html#<tool>`, the first where it names none), beside the sidebar
 * that moves between them, as the app lays out its pages beside its sidebar.
 * Only the tool shown is drawn: another's section asks nothing while its page
 * is not shown. The page of a tool rises into place as it is shown, and the
 * sidebar is there at once. In a narrow window the sidebar is a sheet behind
 * a button in a bar at the top of the page, as the app's is. The page is
 * drawn once it has read which groups are folded, so that none is shown
 * unfolded first.
 */
export function ToolPages({ pages }: { pages: readonly ToolPage[] }) {
  const { name, version } = browser.runtime.getManifest();
  const tools = useMemo(() => pages.map((page) => page.tool), [pages]);
  const ids = useMemo(() => tools.map((tool) => tool.id), [tools]);
  const { tool, group, visit, go } = useAddress(ids);
  const [groups] = useState(shownGroups);
  const folding = useFolding();
  const page = useMemo(
    () => folding && { tool, group, visit, go, groups, folding },
    [tool, group, visit, go, groups, folding],
  );
  const shown = pages.find((each) => each.tool.id === tool) ?? pages[0];
  if (!shown || !page) return null;
  const { Section } = shown;
  return (
    <OptionsPageContext value={page}>
      <SidebarProvider style={SIDEBAR_SIZE}>
        <OptionsSidebar name={name} version={version} tools={tools} page={page} />
        <SidebarInset className="min-w-0 bg-transparent">
          <header className="sticky top-0 z-30 flex items-center gap-3 rounded-none border-x-0 border-t-0 surface-glass px-4 py-2.5 md:hidden">
            <SidebarTrigger />
            <img src="/icon.svg" alt="" className="size-7 shrink-0 rounded-[21%]" />
            <span className="font-semibold tracking-tight text-foreground">{name}</span>
          </header>
          <div className="mx-auto w-full max-w-5xl px-6 pt-10 pb-16">
            <Section key={shown.tool.id} />
          </div>
        </SidebarInset>
      </SidebarProvider>
    </OptionsPageContext>
  );
}
