import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { Button } from "@/ui/button";
import { FoundChoice, FoundFlag } from "@/ui/found-rows";
import { Problem, Standing } from "@/ui/standing";
import { ToolGroup } from "@/ui/tool-group";
import { ToolPart, ToolSection } from "@/ui/tool-section";
import type { LinkHost } from "./link";
import { SeenPosts } from "./SeenPosts";
import type { Settings } from "./settings";
import { SITE_ORIGINS } from "./site";
import { TWITTER_NHANCED } from "./tool";
import { useSettings } from "./use-settings";

/** What each address of the link is, and what it is for. */
const LINK_HOSTS: Record<LinkHost, string> = {
  "x.com": "x.com: the post on Twitter",
  "fixupx.com": "fixupx.com: the Twitter post, its pictures and videos in Discord",
  "fixvx.com": "fixvx.com: the Twitter post, its pictures and videos in Discord",
};

/**
 * Twitter nHanced's section of the options page. Its settings are the
 * browser's own: a change counts at once, in every tab of Twitter that is open,
 * and there is nothing to save. Below them, the posts it remembers (#81).
 */
export function TwitterNhancedOptions() {
  const { kept, change } = useSettings();
  const [leave, askLeave] = useLeave();
  const [failure, setFailure] = useState<string | null>(null);

  const keep = (values: Partial<Settings>) => {
    setFailure(null);
    change(values).catch(() => setFailure("The change could not be kept."));
  };

  return (
    <ToolSection tool={TWITTER_NHANCED} ready={kept !== null}>
      {leave === false && (
        <ToolPart>
          <Problem tone="warn">
            Firefox does not let the extension into Twitter (x.com), so there is no
            share button there: it was taken away in the extension's permissions.
          </Problem>
          <Button size="sm" onClick={askLeave}>
            Allow it on Twitter
          </Button>
        </ToolPart>
      )}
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

/**
 * Whether Firefox lets the content script into Twitter, which the owner can take
 * away in `about:addons`, as it stands now; and what asks for it again, from
 * a click, before anything is awaited, as Firefox asks the owner only then.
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
