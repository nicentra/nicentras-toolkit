import { useState } from "react";
import { FoundChoice, FoundFlag } from "@/ui/found-rows";
import { LeavePart } from "@/ui/leave-part";
import { Standing } from "@/ui/standing";
import { ToolGroup } from "@/ui/tool-group";
import { ToolPart, ToolSection } from "@/ui/tool-section";
import { useLeave } from "@/ui/use-leave";
import type { LinkHost } from "./link";
import { SeenPosts } from "./SeenPosts";
import type { Settings } from "./settings";
import { SITE_ORIGINS } from "./site";
import { TWITTER_NHANCED } from "./tool";
import { useSettings } from "./use-settings";

/** What each address of the link is, and what it is for. */
const LINK_HOSTS: Record<LinkHost, string> = {
  "x.com": "x.com: the post on Twitter",
  "fixupx.com": "fixupx.com: Twitter's pictures and videos in Discord",
  "fixvx.com": "fixvx.com: Twitter's pictures and videos in Discord",
};

/**
 * Twitter nHanced's section of the options page. Its settings are the
 * browser's own: a change counts at once, in every tab of Twitter that is open,
 * and there is nothing to save. Below them, the posts it remembers (#81).
 */
export function TwitterNhancedOptions() {
  const { kept, change } = useSettings();
  const leave = useLeave(SITE_ORIGINS);
  const [failure, setFailure] = useState<string | null>(null);

  const keep = (values: Partial<Settings>) => {
    setFailure(null);
    change(values).catch(() => setFailure("The change could not be kept."));
  };

  return (
    <ToolSection tool={TWITTER_NHANCED} ready={kept !== null}>
      <LeavePart leave={leave} button="Allow it on Twitter">
        Firefox does not let the extension into Twitter (x.com), so there is no share
        button there.
      </LeavePart>
      {kept ? (
        <ToolGroup
          id="share-button"
          title="Share button"
          blurb="A button in each post's bar on Twitter, after Like: one click copies the post's link, likes it, retweets it and follows the poster; a second click takes the like and the retweet back. The follow stays."
        >
          <FoundChoice
            label="Link's address"
            help="Where the copied link goes: the post on Twitter, or the same post on a site that Discord shows with all of its pictures and videos."
            items={LINK_HOSTS}
            chosen={kept.linkHost}
            onChange={(linkHost) => keep({ linkHost })}
            words={Object.values(LINK_HOSTS)}
          />
          <FoundFlag
            label="Follow the poster"
            help="Sharing a post follows its poster too, where you do not follow them yet."
            on={kept.follow}
            onChange={(follow) => keep({ follow })}
          />
        </ToolGroup>
      ) : (
        <ToolPart>
          <Standing tone="busy">Reading the settings…</Standing>
        </ToolPart>
      )}
      <SeenPosts onFailed={setFailure} />
      <ToolPart aria-live="polite">
        {failure && <Standing tone="danger">{failure}</Standing>}
      </ToolPart>
    </ToolSection>
  );
}
