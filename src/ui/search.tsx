// The search of a tool's page of the options page: the words typed into its
// field, and what is found by them. Each part the search may hide says the
// words it is found by (a row its label and what it does, a group its
// heading and what it is for, an entry of a list its name), and each says to
// the part it is in whether it holds what was typed, so that a group knows
// whether anything in it was found, and the page whether anything on it was.
import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { tw } from "@/ui/utils";

/** No words: nothing is looked for, and everything is shown. */
const NONE: readonly string[] = [];

/** The words of what is typed, in lower case: each is looked for, in any case. */
export function wordsOf(typed: string): readonly string[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? words : NONE;
}

/** Whether every word is in what a part says, each in any of its words. */
export function foundIn(
  words: readonly string[],
  said: readonly (string | undefined)[],
): boolean {
  const text = said.filter(Boolean).join("\n").toLowerCase();
  return words.every((word) => text.includes(word));
}

/** The search, as a part sees it from where it is drawn. */
type Scope = {
  /** The words looked for in it; none where everything in it is shown. */
  words: readonly string[];
  /** A part in it says whether it holds what was typed, by a key of its own. */
  report: (key: string, holds: boolean) => void;
};

/** Outside a tool's page, and on it while nothing is typed: everything shown. */
const EVERYTHING: Scope = { words: NONE, report: () => undefined };

const SearchScope = createContext<Scope>(EVERYTHING);

/**
 * Whether any of the parts in a part holds what was typed, as each says it;
 * and what they say it with.
 */
function useHeld(): [boolean, Scope["report"]] {
  const holding = useRef(new Set<string>());
  const [any, setAny] = useState(false);
  const report = useCallback((key: string, holds: boolean) => {
    if (holds) holding.current.add(key);
    else holding.current.delete(key);
    setAny(holding.current.size > 0);
  }, []);
  return [any, report];
}

/**
 * Whether a part's own words hold the words looked for, worked out as these
 * change and only then: a part that the owner is changing, a saved search
 * whose name is typed into, stays shown or hidden while what is typed into
 * the page's field stays the same, whatever its words become. A part the
 * owner has just `added`, as a saved search or an entry of a list, is shown
 * until it changes, whatever its words; one drawn as what the page reads
 * comes in is found by its words, as the others are.
 */
function useOwnWords(
  words: readonly string[],
  said: readonly (string | undefined)[],
  added: boolean,
): boolean {
  const [seen, setSeen] = useState(() => ({
    words,
    holds: added || words.length === 0 || foundIn(words, said),
  }));
  if (seen.words === words) return seen.holds;
  const holds = words.length === 0 || foundIn(words, said);
  setSeen({ words, holds });
  return holds;
}

/** How a part stands in the search. */
export type Finding = {
  /** Whether something is typed into the page's field. */
  searching: boolean;
  /** Whether it holds what was typed, by its own words or those of a part in it; or nothing is. */
  holds: boolean;
  /** Whether it is shown: it holds what was typed, or it says what stands in the way. */
  shown: boolean;
  /** The search for the parts in it: where its own words hold what was typed, it shows them all. */
  scope: Scope;
};

/**
 * How a part stands in the search: by the words it is found by (`said`),
 * by the parts in it, which are handed its `scope`, and by whether it says
 * what stands in the way (`saying`), which is shown whatever is typed.
 */
export function useFound({
  said,
  saying = false,
  added = false,
}: {
  said: readonly (string | undefined)[];
  saying?: boolean;
  /** Whether the owner has just added it, which shows it until what is typed changes. */
  added?: boolean;
}): Finding {
  const { words, report } = useContext(SearchScope);
  const own = useOwnWords(words, said, added);
  const [within, reportWithin] = useHeld();
  const searching = words.length > 0;
  const holds = !searching || own || within;
  const key = useId();
  useLayoutEffect(() => {
    report(key, holds);
    return () => report(key, false);
  }, [report, key, holds]);
  const scope = useMemo(
    () => ({ words: own ? NONE : words, report: reportWithin }),
    [own, words, reportWithin],
  );
  return { searching, holds, shown: holds || saying, scope };
}

/** The search of the parts in a part, as `useFound` gives it. */
export function Within({ scope, children }: { scope: Scope; children: ReactNode }) {
  return <SearchScope value={scope}>{children}</SearchScope>;
}

/**
 * The search of a tool's page, from what is typed into its field: what its
 * groups are handed, and whether any of them holds what was typed.
 */
export function useSearch(typed: string): { scope: Scope; found: boolean } {
  const key = wordsOf(typed).join(" ");
  const words = useMemo(() => wordsOf(key), [key]);
  const [found, report] = useHeld();
  const scope = useMemo(() => ({ words, report }), [words, report]);
  return { scope, found: words.length === 0 || found };
}

/**
 * Whether what is drawn in `part` says what stands in the way: an alert, as
 * every problem and every refused value on the extension's pages is
 * (`Problem`, `FieldReason`), which draws nothing where there is nothing to say.
 */
export function useSaysProblem(part: RefObject<HTMLElement | null>): boolean {
  const subscribe = useCallback(
    (heard: () => void) => {
      const watched = part.current;
      if (!watched) return () => undefined;
      const watching = new MutationObserver(heard);
      watching.observe(watched, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["role"],
      });
      return () => watching.disconnect();
    },
    [part],
  );
  return useSyncExternalStore(
    subscribe,
    () => part.current?.querySelector('[role="alert"]') != null,
  );
}

/**
 * The parts of a group or a list one under the other, with a hairline
 * between two that are shown: the hairlines of `divide-y`, which would draw
 * one under the last part shown where a part after it is hidden.
 */
export const DIVIDED_SHOWN = tw`[&>:not([hidden])~:not([hidden])]:border-t [&>:not([hidden])~:not([hidden])]:border-line-soft`;

/**
 * A part of a tool's page that the search finds by its `words`, and hides
 * while something is typed that neither they nor a part in it hold. It is
 * shown whatever is typed while it says what stands in the way: `saying`, or
 * an alert in it. A row (`found-rows.tsx`), a list as a whole, or an entry
 * of one (`as="li"`).
 */
export function Found({
  as: Part = "div",
  words,
  saying = false,
  added = false,
  className,
  children,
}: {
  as?: "div" | "li";
  words: readonly (string | undefined)[];
  saying?: boolean;
  added?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const part = useRef<HTMLElement>(null);
  const alerting = useSaysProblem(part);
  const { shown, scope } = useFound({
    said: words,
    saying: saying || alerting,
    added,
  });
  return (
    <Part
      ref={(element: HTMLElement | null) => {
        part.current = element;
      }}
      hidden={!shown}
      className={className}
    >
      <Within scope={scope}>{children}</Within>
    </Part>
  );
}
