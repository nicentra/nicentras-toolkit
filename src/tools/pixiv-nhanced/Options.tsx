import { useState } from "react";
import { FoundChoice, FoundFlag } from "@/ui/found-rows";
import { LeavePart } from "@/ui/leave-part";
import { Standing } from "@/ui/standing";
import { ToolGroup } from "@/ui/tool-group";
import { ToolPart, ToolSection } from "@/ui/tool-section";
import { useLeave } from "@/ui/use-leave";
import { LeftOff } from "./LeftOff";
import type { LinkHost } from "./link";
import { PreviewSettings } from "./PreviewSettings";
import type { Settings } from "./settings";
import { SITE_ORIGINS } from "./site";
import { PIXIV_NHANCED } from "./tool";
import { useSettings } from "./use-settings";

/** What each address of the link is, and what it is for. */
const LINK_HOSTS: Record<LinkHost, string> = {
  "www.pixiv.net": "pixiv.net: the artwork on pixiv",
  "www.phixiv.net": "phixiv.net: the artwork shown in Discord",
};

/**
 * Pixiv nHanced's section of the options page. Its settings are the
 * browser's own: a change counts at once, in every tab of pixiv that is
 * open, and there is nothing to save.
 */
export function PixivNhancedOptions() {
  const { kept, change } = useSettings();
  const leave = useLeave(SITE_ORIGINS);
  const [failure, setFailure] = useState<string | null>(null);

  const keep = (values: Partial<Settings>) => {
    setFailure(null);
    change(values).catch(() => setFailure("The change could not be kept."));
  };

  return (
    <ToolSection tool={PIXIV_NHANCED} ready={kept !== null}>
      <LeavePart leave={leave} button="Allow it on pixiv">
        Firefox does not let the extension into pixiv (www.pixiv.net), so there is
        neither the preview nor the share button there, and Danbooru nHanced's preview
        can neither share a work there nor say whether it is bookmarked.
      </LeavePart>
      {kept ? (
        <>
          <PreviewSettings kept={kept} keep={keep} />
          <LeftOff kept={kept} keep={keep} onFailed={setFailure} />
          <ToolGroup
            id="share-button"
            title="Share button"
            blurb="A button beside the heart on an artwork's page on pixiv, and in the preview: one click copies the artwork's link, bookmarks it and follows the artist; a second click takes the bookmark back. The follow stays."
          >
            <FoundChoice
              label="Link's address"
              help="Where the copied link goes: the artwork on pixiv, or the same artwork on a site that Discord shows with the artwork."
              items={LINK_HOSTS}
              chosen={kept.linkHost}
              onChange={(linkHost) => keep({ linkHost })}
              words={Object.values(LINK_HOSTS)}
            />
            <FoundFlag
              label="Follow the artist"
              help="Sharing an artwork follows its artist too, where you do not follow them yet."
              on={kept.follow}
              onChange={(follow) => keep({ follow })}
            />
          </ToolGroup>
        </>
      ) : (
        <ToolPart>
          <Standing tone="busy">Reading the settings…</Standing>
        </ToolPart>
      )}
      <ToolPart aria-live="polite">
        {failure && <Standing tone="danger">{failure}</Standing>}
      </ToolPart>
    </ToolSection>
  );
}
