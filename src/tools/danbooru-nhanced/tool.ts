import { Tags } from "lucide-react";
import type { Tool } from "@/ui/tool-section";
import { SECTION } from "./site";

/** Danbooru nHanced, as the options page names it. */
export const DANBOORU_NHANCED: Tool = {
  id: SECTION,
  icon: Tags,
  title: "Danbooru nHanced",
  blurb:
    "A filter bar, saved searches, + and − beside the tags, and a preview of the posts, on Danbooru's pages of posts.",
};
