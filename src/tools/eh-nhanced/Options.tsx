import { TextSearch } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { Button } from "@/ui/button";
import { Flag } from "@/ui/rows";
import { SettingsGroup } from "@/ui/section-card";
import { Problem, Standing, type Tone } from "@/ui/standing";
import { ToolPart, ToolSection } from "@/ui/tool-section";
import {
  exportFile,
  exportName,
  type Found,
  type How,
  imported,
} from "./script-values";
import { ScriptImport } from "./ScriptImport";
import { getTransmission, type Settings, setTransmission } from "./settings";
import { API_ORIGINS, SECTION, SITE_ORIGINS } from "./site";
import { type Say, TagLists } from "./TagLists";
import { TRACKER_ORIGINS } from "./torrent";
import { TransmissionSettings } from "./TransmissionSettings";
import { useSettings } from "./use-settings";

/**
 * Where the tool needs Firefox's leave: the two sites, the API that suggests
 * artists and gives a gallery's title, and the tracker the torrents are
 * downloaded from.
 */
const ORIGINS = [...SITE_ORIGINS, ...API_ORIGINS, ...TRACKER_ORIGINS];

/**
 * EH nHanced's section of the options page: the query builder's option,
 * its four lists with their scores, Transmission's settings, and what the
 * user script kept, brought over. A change counts at once, in every
 * E-Hentai tab that is open, and there is nothing to save.
 */
export function EhNhancedOptions({ index = 0 }: { index?: number }) {
  const { kept, change } = useSettings();
  const [leave, askLeave] = useLeave();
  const [said, setSaid] = useState<{ tone: Tone; words: string } | null>(null);
  const say: Say = useCallback((tone, words) => setSaid({ tone, words }), []);

  const keep = (values: Partial<Settings>) => {
    setSaid(null);
    change(values).catch(() => say("danger", "The change could not be kept."));
  };

  async function importFound(found: Found, how: How) {
    if (!kept) return;
    const { values, transmission, said: what } = imported(kept, found, how);
    try {
      await change(values);
      if (transmission) await setTransmission(transmission);
      say("ok", `Imported ${what}.`);
    } catch (error) {
      say("danger", "The user script's values could not be kept.");
      throw error;
    }
  }

  function exportKept() {
    if (!kept) return;
    getTransmission().then(
      (transmission) => {
        const url = URL.createObjectURL(
          new Blob([exportFile(kept, transmission)], { type: "application/json" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = exportName();
        link.click();
        // Once the download has taken the file.
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      () => say("danger", "The settings could not be read for the file."),
    );
  }

  return (
    <ToolSection
      id={SECTION}
      icon={TextSearch}
      title="EH nHanced"
      blurb="A query builder over E-Hentai's search, with your lists of artists and tags, the tags you search most first; and a gallery's torrent sent to your Transmission."
      index={index}
      ready={kept !== null}
    >
      {leave === false && (
        <ToolPart>
          <Problem tone="warn">
            Firefox does not let the extension into e-hentai.org and exhentai.org, to
            the site's API that suggests artists, or to its tracker that serves the
            torrents, so not all of this is there: it was taken away in the extension's
            permissions.
          </Problem>
          <Button size="sm" onClick={askLeave}>
            Allow it on E-Hentai
          </Button>
        </ToolPart>
      )}
      {kept ? (
        <>
          <SettingsGroup title="Search">
            <Flag
              label="Sort tags by how often you searched them"
              help="When off, tags are sorted alphabetically. Selected tags always come first, and searches are still counted."
              on={kept.options.scoreSorting}
              onChange={(scoreSorting) =>
                keep({ options: { ...kept.options, scoreSorting } })
              }
            />
          </SettingsGroup>
          <TagLists kept={kept} keep={keep} say={say} />
          <TransmissionSettings say={say} />
          <ScriptImport onImport={importFound} onExport={exportKept} />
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
 * Whether Firefox lets the tool into the sites and to their API, which the
 * owner can take away in `about:addons`, as it stands now; and what asks for
 * it again, from a click, before anything is awaited, as Firefox asks the
 * owner only then.
 */
function useLeave(): [boolean | null, () => void] {
  const [leave, setLeave] = useState<boolean | null>(null);
  useEffect(() => {
    let gone = false;
    const look = () => {
      browser.permissions.contains({ origins: ORIGINS }).then(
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
    browser.permissions.request({ origins: ORIGINS }).then(setLeave, () => undefined);
  };
  return [leave, ask];
}
