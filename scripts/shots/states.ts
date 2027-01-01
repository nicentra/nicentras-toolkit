// Every state `pnpm run shots` pictures, in the order it takes them: each a
// tool, a name, a page, and what brings the page into it (`State` of
// `scene.ts`). A state is added with a few lines in its tool's file.
import { DANBOORU_NHANCED_STATES } from "./danbooru-nhanced.ts";
import { EH_NHANCED_STATES } from "./eh-nhanced.ts";
import { MEDIA_TOOLKIT_STATES } from "./media-toolkit.ts";
import { PIXIV_NHANCED_STATES } from "./pixiv-nhanced.ts";
import type { State } from "./scene.ts";
import { SHOKO_NHANCED_STATES } from "./shoko-nhanced.ts";
import { TWITTER_NHANCED_STATES } from "./twitter-nhanced.ts";

export const STATES: readonly State[] = [
  ...MEDIA_TOOLKIT_STATES,
  ...DANBOORU_NHANCED_STATES,
  ...EH_NHANCED_STATES,
  ...TWITTER_NHANCED_STATES,
  ...PIXIV_NHANCED_STATES,
  ...SHOKO_NHANCED_STATES,
];
