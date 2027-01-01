// Shoko nHanced in the pages of the sites about series: it says what a page is
// about, and draws nothing. Everything of it is in its tool's folder; a site
// more is an entry of `sites.ts` and its address here, which Firefox asks the
// owner for.
import { defineContentScript } from "#imports";
import { start } from "../tools/shoko-nhanced/page/main";

export default defineContentScript({
  matches: [
    "https://anidb.net/*",
    "https://anilist.co/*",
    "https://myanimelist.net/*",
    "https://hanime.tv/*",
    "https://hstream.moe/*",
  ],
  runAt: "document_end",
  main(context) {
    context.onInvalidated(start());
  },
});
