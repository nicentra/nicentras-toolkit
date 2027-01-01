import { useCallback, useState } from "react";
import { browser } from "wxt/browser";
import { PageHeader } from "@/ui/page-header";
import { TabLeave, type ToolSites, useTabLeave } from "@/ui/tab-leave";
import { cn } from "@/ui/utils";
import { SITE_ORIGINS as DANBOORU } from "../../tools/danbooru-nhanced/site";
import { DANBOORU_NHANCED } from "../../tools/danbooru-nhanced/tool";
import { ORIGINS as E_HENTAI } from "../../tools/eh-nhanced/site";
import { EH_NHANCED } from "../../tools/eh-nhanced/tool";
import { MediaToolkitPopup } from "../../tools/media-toolkit/Popup";
import { SITE_ORIGINS as PIXIV } from "../../tools/pixiv-nhanced/site";
import { PIXIV_NHANCED } from "../../tools/pixiv-nhanced/tool";
import { ORIGINS as SHOKO } from "../../tools/shoko-nhanced/leave";
import { ShokoNhancedPopup } from "../../tools/shoko-nhanced/Popup";
import { SHOKO_NHANCED } from "../../tools/shoko-nhanced/tool";
import { SITE_ORIGINS as TWITTER } from "../../tools/twitter-nhanced/site";
import { TWITTER_NHANCED } from "../../tools/twitter-nhanced/tool";

/** The tools with a part in a site's page, and where each needs Firefox's leave. */
const SITES: readonly ToolSites[] = [
  { tool: DANBOORU_NHANCED, origins: DANBOORU },
  { tool: EH_NHANCED, origins: E_HENTAI },
  { tool: TWITTER_NHANCED, origins: TWITTER },
  { tool: PIXIV_NHANCED, origins: PIXIV },
  { tool: SHOKO_NHANCED, origins: SHOKO },
];

/**
 * What the toolbar button opens: a block for each tool that has something to
 * say there. Shoko nHanced's is there only over a page about a series, above
 * the others, so they are seen once it is known whether it is: they would
 * jump down as it came. Until then they take their room and nothing else. Not
 * by `visibility`, which a button's own transition has follow some frames
 * late: it would be gone from under a click when the rest is there. Above
 * them all is what the popup says over a tool's site that Firefox does not let
 * the extension into, which they wait for likewise.
 */
export function App() {
  const { name, version } = browser.runtime.getManifest();
  const [known, setKnown] = useState(false);
  const isKnown = useCallback(() => setKnown(true), []);
  const leave = useTabLeave(SITES);
  const ready = known && leave !== undefined;
  return (
    <main className="p-4">
      <PageHeader name={name} version={version} where="popup" />
      <div inert={!ready} className={cn("space-y-4", !ready && "opacity-0")}>
        {leave && <TabLeave {...leave} />}
        <ShokoNhancedPopup onKnown={isKnown} />
        <MediaToolkitPopup />
      </div>
    </main>
  );
}
