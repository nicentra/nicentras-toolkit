import { ArrowDownToLine } from "lucide-react";
import type { Tool } from "@/ui/tool-section";

/** Media Toolkit, as the options page and the popup name it. */
export const MEDIA_TOOLKIT: Tool = {
  id: "media-toolkit",
  icon: ArrowDownToLine,
  title: "Media Toolkit",
  blurb:
    "Sends the browser's sessions of sites to Media Toolkit, the app on this machine that downloads with yt-dlp, so that it can download what needs an account. Only a click sends, and only to this machine.",
};
