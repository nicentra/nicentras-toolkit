// EH nHanced in E-Hentai's and ExHentai's pages: the query builder and the
// search rewritten where the page has the site's search, and the gear on a
// gallery's torrents page. Everything of it is in its tool's folder; the
// stylesheet goes into the manifest with the script, so that Firefox puts it
// into the page.
import { defineContentScript } from "#imports";
import "../tools/eh-nhanced/page/page.css";
import { start } from "../tools/eh-nhanced/page/main";

export default defineContentScript({
  matches: ["https://e-hentai.org/*", "https://exhentai.org/*"],
  runAt: "document_end",
  main() {
    void start();
  },
});
