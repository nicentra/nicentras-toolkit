import { Clapperboard } from "lucide-react";
import type { Tool } from "@/ui/tool-section";
import { SECTION } from "./sites";

/** Shoko nHanced, as the extension's pages name it. */
export const SHOKO_NHANCED: Tool = {
  id: SECTION,
  icon: Clapperboard,
  title: "Shoko nHanced",
  blurb:
    "On a page about a series, on AniDB, AniList, MyAnimeList, hanime.tv and hstream.moe: the toolbar's icon says whether your Shoko has it, and the popup which episodes.",
};
