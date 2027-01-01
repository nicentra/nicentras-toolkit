import { useCallback, useState } from "react";
import { Button } from "@/ui/button";
import { Problem, Standing } from "@/ui/standing";
import { ToolPart, ToolSection } from "@/ui/tool-section";
import { ANILIST_ORIGINS } from "./anilist";
import { ShokoSettings } from "./ShokoSettings";
import { SITES } from "./sites";
import { SHOKO_NHANCED } from "./tool";
import { useSitesLeave } from "./use-sites-leave";
import { YourAnswers } from "./YourAnswers";

/**
 * Shoko nHanced's section of the options page (#129): where Shoko is, what is
 * known of it, and what the owner answered to "Maybe this one?". A change
 * counts at once, on the icon of every open tab.
 */
export function ShokoNhancedOptions() {
  const [withdrawn, askLeave] = useSitesLeave();
  const [failed, setFailed] = useState("");
  const onFailed = useCallback((words: string) => setFailed(words), []);
  return (
    <ToolSection tool={SHOKO_NHANCED}>
      {withdrawn.length > 0 && (
        <ToolPart>
          <Problem tone="warn">
            Firefox does not let the extension into {namesOf(withdrawn)}, so nothing is
            said of its pages: it was taken away in the extension's permissions.
          </Problem>
          <Button size="sm" onClick={askLeave}>
            Allow it again
          </Button>
        </ToolPart>
      )}
      <ShokoSettings onFailed={onFailed} />
      <YourAnswers onFailed={onFailed} />
      <ToolPart aria-live="polite">
        {failed && <Standing tone="danger">{failed}</Standing>}
      </ToolPart>
    </ToolSection>
  );
}

/** What the sites of `origins` call themselves: "AniDB, AniList and hanime.tv". */
function namesOf(origins: readonly string[]): string {
  const names = origins.map((origin) =>
    ANILIST_ORIGINS.includes(origin)
      ? "AniList's API"
      : (SITES.find((site) => origin === `${site.origin}/*`)?.name ?? origin),
  );
  return new Intl.ListFormat("en").format(names);
}
