// The background script: each tool's background part, listening for what its
// pages ask. A new tool adds its own line here.
import { defineBackground } from "#imports";
import { listen as listenDanbooruNhanced } from "../tools/danbooru-nhanced/messages";
import { listen as listenMediaToolkit } from "../tools/media-toolkit/messages";

export default defineBackground(() => {
  listenMediaToolkit();
  listenDanbooruNhanced();
});
