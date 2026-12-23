import { Palette } from "lucide-react";
import type { Tool } from "@/ui/tool-section";
import { SECTION } from "./site";

/** Pixiv nHanced, as the options page names it. */
export const PIXIV_NHANCED: Tool = {
  id: SECTION,
  icon: Palette,
  title: "Pixiv nHanced",
  blurb:
    "A button beside the bookmark's heart on an artwork's page on pixiv that copies the artwork's link, bookmarks it and follows the artist, in one click; a second click takes the bookmark back.",
};
