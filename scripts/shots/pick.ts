// What `pnpm run shots` decides before it starts a browser: which states the
// command line picks, and the name of each picture's file.

/**
 * Where a state is pictured: the popup, the options page, or a site's page
 * that a tool draws in.
 */
export type PageName = "popup" | "options" | "site";

/** What names a state: its tool, its own name, and the page it is pictured on. */
export type Named = { tool: string; name: string; page: PageName };

/**
 * The windows each page is pictured in, by the label its files carry, as
 * the width of the page's viewport. The popup is pictured at its own width
 * (its `<body>`, `w-88`), in a window wider than it. The options page at a
 * narrow width and a wide one: a row's control stands below its label below
 * Tailwind's `lg` (1024px), and beside it from there. A site's page at one
 * desktop width.
 */
export const WINDOWS: Record<PageName, Record<string, number>> = {
  popup: { "": 480 },
  options: { narrow: 640, wide: 1280 },
  site: { "": 1280 },
};

/** A state's id: `media-toolkit.sent.options`. */
export function idOf({ tool, name, page }: Named): string {
  return `${tool}.${name}.${page}`;
}

/**
 * The file of a state's picture in a window: its id and the window's label,
 * so that the files sort by tool, then by state, then by page:
 * `media-toolkit.sent.options-narrow.png`, `media-toolkit.sent.popup.png`.
 */
export function fileOf(state: Named, label: string): string {
  return `${idOf(state)}${label ? `-${label}` : ""}.png`;
}

/** The file a state's failure is pictured in, beside its pictures. */
export function failedFileOf(state: Named): string {
  return `${idOf(state)}.failed.png`;
}

/** Whether a file in the pictures' folder is one of `state`'s. */
export function isFileOf(state: Named, file: string): boolean {
  return file.startsWith(`${idOf(state)}.`) || file.startsWith(`${idOf(state)}-`);
}

/**
 * The states the words of a command line pick, in the list's order, and the
 * words that pick none. No word picks every state. A word picks each state
 * of which it names the tool, the name or the page (`media-toolkit`, `sent`,
 * `popup`), or whose id it matches, where `*` stands for anything
 * (`media-toolkit.sent.*`, `*.preview*`).
 */
export function pick<T extends Named>(
  states: readonly T[],
  words: readonly string[],
): { picked: T[]; unknown: string[] } {
  if (!words.length) return { picked: [...states], unknown: [] };
  const picks = (word: string, state: T) =>
    word === state.tool ||
    word === state.name ||
    word === state.page ||
    matches(word, idOf(state));
  return {
    picked: states.filter((state) => words.some((word) => picks(word, state))),
    unknown: words.filter((word) => !states.some((state) => picks(word, state))),
  };
}

/** Whether `id` is what `pattern` says, where `*` stands for anything. */
function matches(pattern: string, id: string): boolean {
  const parts = pattern
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${parts.join(".*")}$`).test(id);
}

/** Every id of a list, which would be ambiguous where two states had one. */
export function duplicateIds(states: readonly Named[]): string[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const state of states) {
    const id = idOf(state);
    if (seen.has(id)) twice.add(id);
    seen.add(id);
  }
  return [...twice];
}
