// Twitter nHanced in X's pages: the share button in each post's bar. X is
// one page that draws what is asked for as it goes, so the content script
// runs on every page of it. Everything of it is in its tool's folder; the
// stylesheet goes into the manifest with the script, so that Firefox puts it
// into the page.
import { defineContentScript } from "#imports";
import "../tools/twitter-nhanced/page/page.css";
import { start } from "../tools/twitter-nhanced/page/main";

export default defineContentScript({
  matches: ["https://x.com/*"],
  runAt: "document_end",
  main() {
    void start();
  },
});
