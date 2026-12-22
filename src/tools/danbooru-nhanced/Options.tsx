import { useCallback, useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { Button } from "@/ui/button";
import { FoundFlag } from "@/ui/found-rows";

import { Problem, Standing, type Tone } from "@/ui/standing";
import { ToolGroup } from "@/ui/tool-group";
import { ToolPart, ToolSection } from "@/ui/tool-section";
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
  const [leave, askLeave] = useLeave();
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
      {leave === false && (
        <ToolPart>
          <Problem tone="warn">
            Firefox does not let the extension into danbooru.donmai.us, so none of this
            is there: it was taken away in the extension's permissions.
          </Problem>
          <Button size="sm" onClick={askLeave}>
            Allow it on Danbooru
          </Button>
        </ToolPart>
      )}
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

/**
 * Whether Firefox lets the content script into Danbooru, which the owner can
 * take away in `about:addons`, as it stands now; and what asks for it again,
 * from a click, before anything is awaited, as Firefox asks the owner only
 * then.
 */
function useLeave(): [boolean | null, () => void] {
  const [leave, setLeave] = useState<boolean | null>(null);
  useEffect(() => {
    let gone = false;
    const look = () => {
      browser.permissions.contains({ origins: SITE_ORIGINS }).then(
        (has) => {
          if (!gone) setLeave(has);
        },
        () => undefined,
      );
    };
    look();
    browser.permissions.onAdded.addListener(look);
    browser.permissions.onRemoved.addListener(look);
    return () => {
      gone = true;
      browser.permissions.onAdded.removeListener(look);
      browser.permissions.onRemoved.removeListener(look);
    };
  }, []);
  const ask = () => {
    browser.permissions
      .request({ origins: SITE_ORIGINS })
      .then(setLeave, () => undefined);
  };
  return [leave, ask];
}
