import { tw } from "@/ui/utils";

/**
 * The surface of what floats over the page: a menu, a select's list, a
 * popover, a hover card, a list of suggestions. How it comes and goes is
 * here too, from the side it opens on. Its padding, its width and how it
 * lays out what is in it are each one's own.
 */
export const POPUP_SURFACE = tw`z-50 origin-(--transform-origin) rounded-xl bg-popover/95 text-popover-foreground shadow-float-lg ring-1 ring-line backdrop-blur-xl duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`;

/**
 * A row of what floats: a menu's item, a select's option, a suggestion. Its
 * padding is its own, and so is the mark of the row that is on: the focus
 * in a menu and a select, the highlight in a list of suggestions, whose
 * rows never take the focus.
 */
export const POPUP_ROW = tw`flex cursor-default items-center gap-2 rounded-lg py-1.5 text-sm outline-hidden select-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`;
