import { FoundChoice, FoundFlag, FoundNumberRow } from "@/ui/found-rows";
import { ToolGroup } from "@/ui/tool-group";
import type { ImageQuality, Settings } from "./settings";

const QUALITIES: Record<ImageQuality, string> = {
  auto: "Automatic",
  original: "Always the original file",
};

/**
 * The preview's settings, as Danbooru nHanced has its own. Each counts from
 * the preview's next use in an open tab, but for the tags' English, which a
 * preview that is open shows or hides at once; and switching the hover off
 * stops one under way.
 */
export function PreviewSettings({
  kept,
  keep,
}: {
  kept: Settings;
  keep: (values: Partial<Settings>) => void;
}) {
  return (
    <ToolGroup
      id="preview"
      title="Preview"
      blurb="A work over the whole page, from its thumbnail anywhere pixiv lists works: ← and →, or A and D, go from work to work; ↑ and ↓, or W and S, and the wheel from image to image; and Esc closes it. Its share button, or E, goes by the settings below."
    >
      <FoundFlag
        label="Open when hovering over a thumbnail"
        help="Off, the preview does not open."
        on={kept.hoverPreview}
        onChange={(hoverPreview) => keep({ hoverPreview })}
      />
      <FoundNumberRow
        label="Hover delay"
        help="How long the pointer rests on a thumbnail before the preview opens."
        value={kept.hoverDelay}
        min={0}
        max={10_000}
        step={50}
        unit="ms"
        onChange={(hoverDelay) => keep({ hoverDelay })}
      />
      <FoundFlag
        label="Continue to the next or previous page"
        help="At the end of a page, the preview has pixiv go to the next page, or to the previous one at its start, and goes on there."
        on={kept.crossPage}
        onChange={(crossPage) => keep({ crossPage })}
      />
      <FoundNumberRow
        label="Preload"
        help="The next works the way you go are loaded ahead, and a couple behind, so that they show at once; so is the one the pointer rests on, before the preview opens. Each asks pixiv for the work and its first image. 0 loads none ahead."
        value={kept.preloadRange}
        min={0}
        max={10}
        unit="works ahead"
        onChange={(preloadRange) => keep({ preloadRange })}
      />
      <FoundChoice
        label="Image quality"
        help="Automatic shows pixiv's picture of 1200 pixels unless the screen needs more detail than it has."
        items={QUALITIES}
        chosen={kept.imageQuality}
        onChange={(imageQuality) => keep({ imageQuality })}
      />
      <FoundFlag
        label="Show tags in English"
        help="Each tag has pixiv's English translation beside it, in smaller letters, where pixiv has one, whichever language pixiv is in. Off, the tags stand alone."
        on={kept.tagTranslations}
        onChange={(tagTranslations) => keep({ tagTranslations })}
      />
    </ToolGroup>
  );
}
