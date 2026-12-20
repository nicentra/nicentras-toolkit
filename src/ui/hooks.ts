// Of Media Toolkit's `src/frontend/src/lib/hooks.ts`, what the extension's
// pages use, as the app has it: the rest needs the app's router and its API.

const LESS_MOTION = "(prefers-reduced-motion: reduce)";

/** Whether the system asks for less motion: nothing plays by itself. */
export function lessMotion(): boolean {
  return window.matchMedia?.(LESS_MOTION).matches ?? false;
}
