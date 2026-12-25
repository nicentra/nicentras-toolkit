import { ArrowDownToLine } from "lucide-react";
import type { Tool } from "@/ui/tool-section";

/** Media Toolkit, as the options page and the popup name it. */
export const MEDIA_TOOLKIT: Tool = {
  id: "media-toolkit",
  icon: ArrowDownToLine,
  title: "Media Toolkit",
  blurb:
    "Sends the browser's sessions of sites to Media Toolkit, the app that downloads with yt-dlp, so that it can download what needs an account. A click sends them, and a change of a session where you turn that on, and only to the app.",
};
