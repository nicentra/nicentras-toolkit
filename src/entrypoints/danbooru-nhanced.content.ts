// Danbooru nHanced in Danbooru's pages of posts: the front page, a search, and
// a post. Everything of it is in its tool's folder; the stylesheet goes into
// the manifest with the script, so that Firefox puts it into the page.
import { defineContentScript } from "#imports";
import "../tools/danbooru-nhanced/page/page.css";
import { start } from "../tools/danbooru-nhanced/page/main";

export default defineContentScript({
  matches: [
    "https://danbooru.donmai.us/",
    "https://danbooru.donmai.us/?*",
    "https://danbooru.donmai.us/posts*",
  ],
  runAt: "document_end",
  main() {
    void start();
  },
});
