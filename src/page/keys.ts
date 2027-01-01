// The keys of something that lies over a site's page and takes them all, as a
// preview does: each tool has its own table of what a key does (`keys.ts` of
// its preview), and this is the rule for every key, so that nothing happens
// behind it.

/**
 * What becomes of a key pressed while it is open: left to the browser
 * (`pass`: a chord, Tab, and Enter or Space on a control of its own, which
 * they press); or kept from the page, and what it does, if anything. `keys`
 * names each key it takes by `KeyboardEvent.key`, a letter in lower case.
 */
export function takeKey<Action extends string>(
  keys: Readonly<Record<string, Action>>,
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">,
  onControl: boolean,
): "pass" | { action: Action | null } {
  if (event.ctrlKey || event.metaKey || event.altKey || event.key === "Tab")
    return "pass";
  if (onControl && (event.key === "Enter" || event.key === " ")) return "pass";
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  return { action: Object.hasOwn(keys, key) ? (keys[key] ?? null) : null };
}
