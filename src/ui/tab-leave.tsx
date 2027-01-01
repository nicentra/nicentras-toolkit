// What the popup says over a page of a tool's site that Firefox does not let
// the extension into: the click that opened the popup let it into that page
// alone (`use-leave.ts`).
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { Button } from "@/ui/button";
import { Problem } from "@/ui/standing";
import type { Tool } from "@/ui/tool-section";
import { useLeave } from "@/ui/use-leave";

/** A tool and the origins it needs Firefox's leave for, its sites' among them. */
export type ToolSites = { tool: Tool; origins: readonly string[] };

type On = ToolSites & { site: string };

const NONE: readonly string[] = [];

/** The tool of `tools` whose site `url` is on, and that site. */
function toolOn(url: string | undefined, tools: readonly ToolSites[]): On | null {
  const site = url && URL.canParse(url) ? `${new URL(url).origin}/*` : null;
  const on = site && tools.find(({ origins }) => origins.includes(site));
  return on ? { ...on, site } : null;
}

/**
 * The tool of the site that the popup was opened over, where Firefox does not
 * let the extension into that site, and what asks for all of the tool's that
 * are missing: undefined until that is known, null where nothing is.
 */
export function useTabLeave(
  tools: readonly ToolSites[],
): { tool: Tool; ask: () => void } | null | undefined {
  const [on, setOn] = useState<On | null>();
  const { missing, ask } = useLeave(on?.origins ?? NONE);
  useEffect(() => {
    let gone = false;
    browser.tabs.query({ active: true, currentWindow: true }).then(
      ([tab]) => {
        if (!gone) setOn(toolOn(tab?.url, tools));
      },
      () => {
        if (!gone) setOn(null);
      },
    );
    return () => {
      gone = true;
    };
  }, [tools]);
  if (on === undefined) return undefined;
  if (on === null) return null;
  if (missing === null) return undefined;
  return missing.includes(on.site) ? { tool: on.tool, ask } : null;
}

export function TabLeave({ tool, ask }: { tool: Tool; ask: () => void }) {
  return (
    <div className="space-y-2.5">
      <Problem tone="warn">
        Firefox lets {tool.title} into this site only once you click the icon, page by
        page. Allow its sites, and it works there by itself.
      </Problem>
      <Button
        size="sm"
        onClick={() => {
          ask();
          // Firefox's question is asked beside the popup, which would lie over
          // it. It is answered without the popup as well.
          window.close();
        }}
      >
        Allow its sites
      </Button>
    </div>
  );
}
