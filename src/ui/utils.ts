import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * Tailwind's merge, told the steps of the type scale that are the app's own
 * (`--text-*` of `index.css`): without them `text-xs-plus` would be taken for
 * a colour, and put in the place of `text-muted-foreground`.
 */
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ["3xs", "2xs", "xs-plus"] } },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Tailwind's classes kept apart from where they are used, in a constant or a table
 * (`` const CARDS = tw`grid gap-x-4 …` ``): the string as it is written, marked so
 * that Oxlint's Tailwind rules check it and Oxfmt sorts it, as they do one written in a
 * `className` or a `cn()`, which they read and a plain string they do not (#1129).
 */
export const tw = String.raw;
