import { useCallback, useState } from "react";
import { FoundFlag } from "@/ui/found-rows";

import { LeavePart } from "@/ui/leave-part";
import { Standing, type Tone } from "@/ui/standing";
import { ToolGroup } from "@/ui/tool-group";
import { ToolPart, ToolSection } from "@/ui/tool-section";
import { useLeave } from "@/ui/use-leave";
import { BarControls } from "./BarControls";
import type { How } from "./ImportFound";
import { PreviewSettings } from "./PreviewSettings";
import { merged } from "./saved-searches";
import { SavedSearches, type Say } from "./SavedSearches";
import { type Found, foundWords } from "./script-values";
import { ScriptImport } from "./ScriptImport";
import type { Settings } from "./settings";
import { SITE_ORIGINS } from "./site";
import { DANBOORU_NHANCED } from "./tool";
import { useSettings } from "./use-settings";

/**
 * Danbooru nHanced's section of the options page. Its settings are the
 * browser's own, as the app's "Interface" is: a change counts at once, in
 * every Danbooru tab that is open, and there is nothing to save.
 */
export function DanbooruNhancedOptions() {
  const { kept, change } = useSettings();
  const leave = useLeave(SITE_ORIGINS);
  const [said, setSaid] = useState<{ tone: Tone; words: string } | null>(null);
  const say: Say = useCallback((tone, words) => setSaid({ tone, words }), []);

  const keep = (values: Partial<Settings>) => {
    setSaid(null);
    change(values).catch(() => say("danger", "The change could not be kept."));
  };

  async function importFound(found: Found, how: How) {
    const values: Partial<Settings> = { ...found.settings };
    if (found.searches)
      values.savedSearches =
        how === "replace"
          ? found.searches
          : merged(kept?.savedSearches ?? [], found.searches);
    try {
      await change(values);
      say("ok", `Imported ${foundWords(found)}.`);
    } catch (error) {
      say("danger", "The user script's values could not be kept.");
      throw error;
    }
  }

  return (
    <ToolSection tool={DANBOORU_NHANCED} ready={kept !== null}>
      <LeavePart leave={leave} button="Allow it on Danbooru">
        Firefox does not let the extension into danbooru.donmai.us, so none of this is
        there.
      </LeavePart>
      {kept ? (
        <>
          <BarControls
            items={kept.toolbarItems}
            onChange={(toolbarItems) => keep({ toolbarItems })}
          />
          <ToolGroup id="sidebar" title="Sidebar">
            <FoundFlag
              label="+ and − beside the tags"
              help="+ adds a tag to the search and − leaves it out, and the search is made; a shift-click only changes the query."
              on={kept.tagButtons}
              onChange={(tagButtons) => keep({ tagButtons })}
            />
          </ToolGroup>
          <PreviewSettings kept={kept} keep={keep} />
          <SavedSearches
            searches={kept.savedSearches}
            onChange={(savedSearches) => keep({ savedSearches })}
            say={say}
          />
          <ScriptImport onImport={importFound} />
        </>
      ) : (
        <ToolPart>
          <Standing tone="busy">Reading the settings…</Standing>
        </ToolPart>
      )}
      <ToolPart aria-live="polite">
        {said && <Standing tone={said.tone}>{said.words}</Standing>}
      </ToolPart>
    </ToolSection>
  );
}
