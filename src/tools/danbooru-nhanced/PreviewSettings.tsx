import {
  FoundAmountRow,
  FoundChoice,
  FoundFlag,
  FoundNumberRow,
} from "@/ui/found-rows";
import { ToolGroup } from "@/ui/tool-group";
import type { ImageQuality, Settings } from "./settings";

const QUALITIES: Record<ImageQuality, string> = {
  auto: "Automatic",
  original: "Always the original file",
};

/**
 * The preview's settings, the user script's "Preview" and "Videos", as two
 * groups of the section. Each counts from the preview's next use in an open
 * tab, and switching the hover off stops one under way.
 */
export function PreviewSettings({
  kept,
  keep,
}: {
  kept: Settings;
  keep: (values: Partial<Settings>) => void;
}) {
  return (
    <>
      <ToolGroup
        id="preview"
        title="Preview"
        blurb="A post over the whole page, from its thumbnail in a list of posts: ← and →, or A and D, go from post to post, and Esc closes it. Its share button, or E, shares a source on Twitter by Twitter nHanced's settings, and one on pixiv by Pixiv nHanced's."
      >
        <FoundFlag
          label="Open when hovering over a thumbnail"
          help="Else it opens with a click in the Gallery mode of the sidebar's Mode. The filter bar's Preview toggle switches this too."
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
          help="At the end of a page, the preview loads the next page, or the previous one at its start, and goes on there."
          on={kept.crossPage}
          onChange={(crossPage) => keep({ crossPage })}
        />
        <FoundNumberRow
          label="Preload"
          help="The posts around the one shown are loaded ahead, so that they show at once; of their videos, the two nearest."
          value={kept.preloadRange}
          min={0}
          max={20}
          unit="posts in each direction"
          onChange={(preloadRange) => keep({ preloadRange })}
        />
        <FoundChoice
          label="Image quality"
          help="Automatic shows the sample unless the screen needs more detail than it has."
          items={QUALITIES}
          chosen={kept.imageQuality}
          onChange={(imageQuality) => keep({ imageQuality })}
        />
        <FoundFlag
          label="Show the picture's text"
          help="The translated notes over the picture, and the artist's words beside it, where a post has them. Text in the preview's bar, or R, switches this too."
          on={kept.showText}
          onChange={(showText) => keep({ showText })}
        />
      </ToolGroup>
      <ToolGroup id="videos" title="Videos">
        <FoundFlag
          label="Play with sound"
          help="M in the preview and the filter bar's Sound toggle switch this too. Where Firefox lets a video play only muted, it does, and this stays as it is."
          on={kept.sound}
          onChange={(sound) => keep({ sound })}
        />
        <FoundAmountRow
          label="Volume"
          help="Where a video starts. A change of it in the preview's video is kept here too."
          value={Math.round(kept.volume * 100)}
          min={0}
          max={100}
          unit="%"
          onChange={(percent) => keep({ volume: percent / 100 })}
        />
        <FoundFlag
          label="Loop videos"
          help="A video starts again at its end."
          on={kept.loopVideos}
          onChange={(loopVideos) => keep({ loopVideos })}
        />
      </ToolGroup>
    </>
  );
}
