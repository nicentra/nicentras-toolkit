// Pixiv nHanced in pixiv's pages: the share button on an artwork's page, and
// the preview over the pages that list works. pixiv goes from page to page
// without a load, so the content script runs on every page of it, and both
// follow what the page shows.
// Everything of it is in its tool's folder; the stylesheet goes into the
// manifest with the script, so that Firefox puts it into the page.
import { defineContentScript } from "#imports";
import "../tools/pixiv-nhanced/page/page.css";
import { start } from "../tools/pixiv-nhanced/page/main";

export default defineContentScript({
  matches: ["https://www.pixiv.net/*"],
  runAt: "document_end",
  main() {
    void start();
  },
});
