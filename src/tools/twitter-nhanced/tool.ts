import { Bird } from "lucide-react";
import type { Tool } from "@/ui/tool-section";
import { SECTION } from "./site";

/** Twitter nHanced, as the options page names it. */
export const TWITTER_NHANCED: Tool = {
  id: SECTION,
  icon: Bird,
  title: "Twitter nHanced",
  blurb:
    "A button in each post's bar on Twitter that copies the post's link, likes it, retweets it and follows the poster, in one click; a second click takes the like and the retweet back.",
};
