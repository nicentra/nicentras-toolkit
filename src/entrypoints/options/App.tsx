import { type ToolPage, ToolPages } from "@/ui/tool-pages";
import { DanbooruNhancedOptions } from "../../tools/danbooru-nhanced/Options";
import { DANBOORU_NHANCED } from "../../tools/danbooru-nhanced/tool";
import { EhNhancedOptions } from "../../tools/eh-nhanced/Options";
import { EH_NHANCED } from "../../tools/eh-nhanced/tool";
import { MediaToolkitOptions } from "../../tools/media-toolkit/Options";
import { MEDIA_TOOLKIT } from "../../tools/media-toolkit/tool";
import { PixivNhancedOptions } from "../../tools/pixiv-nhanced/Options";
import { PIXIV_NHANCED } from "../../tools/pixiv-nhanced/tool";
import { TwitterNhancedOptions } from "../../tools/twitter-nhanced/Options";
import { TWITTER_NHANCED } from "../../tools/twitter-nhanced/tool";

/** The tools, in the sidebar's order: the first is the page the options open at. */
const PAGES: readonly ToolPage[] = [
  { tool: MEDIA_TOOLKIT, Section: MediaToolkitOptions },
  { tool: DANBOORU_NHANCED, Section: DanbooruNhancedOptions },
  { tool: EH_NHANCED, Section: EhNhancedOptions },
  { tool: TWITTER_NHANCED, Section: TwitterNhancedOptions },
  { tool: PIXIV_NHANCED, Section: PixivNhancedOptions },
];

/** The extension's options: a page for each tool. */
export function App() {
  return <ToolPages pages={PAGES} />;
}
