import { useCallback, useState } from "react";
import { LeavePart } from "@/ui/leave-part";
import { Standing } from "@/ui/standing";
import { ToolPart, ToolSection } from "@/ui/tool-section";
import { useLeave } from "@/ui/use-leave";
import { namesOf, ORIGINS } from "./leave";
import { ShokoSettings } from "./ShokoSettings";
import { SHOKO_NHANCED } from "./tool";
import { YourAnswers } from "./YourAnswers";

/**
 * Shoko nHanced's section of the options page (#129): where Shoko is, what is
 * known of it, and what the owner answered to "Maybe this one?". A change
 * counts at once, on the icon of every open tab.
 */
export function ShokoNhancedOptions() {
  const leave = useLeave(ORIGINS);
  const [failed, setFailed] = useState("");
  const onFailed = useCallback((words: string) => setFailed(words), []);
  return (
    <ToolSection tool={SHOKO_NHANCED}>
      <LeavePart leave={leave} button="Allow its sites">
        Firefox does not let the extension into {namesOf(leave.missing ?? [])}, so the
        icon says nothing of a page there until you click it.
      </LeavePart>
      <ShokoSettings onFailed={onFailed} sites={leave.missing ?? []} />
      <YourAnswers onFailed={onFailed} />
      <ToolPart aria-live="polite">
        {failed && <Standing tone="danger">{failed}</Standing>}
      </ToolPart>
    </ToolSection>
  );
}
