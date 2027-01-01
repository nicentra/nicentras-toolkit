import { Palette } from "lucide-react";
import type { Tool } from "@/ui/tool-section";
import { SECTION } from "./site";

/** Pixiv nHanced, as the options page names it. */
export const PIXIV_NHANCED: Tool = {
  id: SECTION,
  icon: Palette,
  title: "Pixiv nHanced",
  blurb:
    "On pixiv: a preview of a work over the page, from its thumbnail, with all of its images; where you left off in the feed of the artists you follow; and a button, in the preview and on an artwork's page, that copies the artwork's link, bookmarks it and follows the artist, in one click. A second click takes the bookmark back.",
};
