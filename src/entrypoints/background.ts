// The background script: each tool's background part, listening for what its
// pages ask, and for what else the tool goes by. A new tool adds its own line
// here. All of it is listened for before anything is awaited: Firefox starts
// the script only for a listener that was added so.
import { defineBackground } from "#imports";
import { listen as listenDanbooruNhanced } from "../tools/danbooru-nhanced/messages";
import { listen as listenEhNhanced } from "../tools/eh-nhanced/messages";
import { listen as listenForSessionChanges } from "../tools/media-toolkit/auto-send";
import { listen as listenMediaToolkit } from "../tools/media-toolkit/messages";
import { listen as listenPixivNhanced } from "../tools/pixiv-nhanced/follow";
import { listen as listenForPixivOptions } from "../tools/pixiv-nhanced/open-options";
import { listen as listenShokoNhanced } from "../tools/shoko-nhanced/messages";
import { listen as listenTwitterNhanced } from "../tools/twitter-nhanced/search";

export default defineBackground(() => {
  listenMediaToolkit();
  listenForSessionChanges();
  listenDanbooruNhanced();
  listenEhNhanced();
  listenPixivNhanced();
  listenForPixivOptions();
  listenTwitterNhanced();
  listenShokoNhanced();
});
