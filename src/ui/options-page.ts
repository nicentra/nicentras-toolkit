// The options page: a page for each tool, the one the address names
// (`options.html#<tool>`, or `#<tool>/<group>` at one of its groups), and
// the sidebar that moves between them and lists the groups of the tool
// shown. What the page, the tool's section, its groups and the sidebar share
// of it is here (`OptionsPageContext`); how it is drawn is `tool-pages.tsx`'s
// and `options-sidebar.tsx`'s.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import type { Folding } from "@/ui/folded";
import { lessMotion } from "@/ui/hooks";

/** Where the address says the page is: a tool's page, at one of its groups or at its top. */
export type Address = { tool: string; group: string | null };

/**
 * What the address's fragment names, of the tools `ids`: the tool, and the
 * group after it (`#danbooru-nhanced/saved-searches`). A fragment that names
 * none of them, or none at all, is the first tool's page.
 */
export function addressOf(hash: string, ids: readonly string[]): Address {
  let said = hash.replace(/^#/, "");
  try {
    said = decodeURIComponent(said);
  } catch {
    // Written by hand, and not as an address writes it: taken as it is.
  }
  const [tool = "", ...group] = said.split("/");
  if (!ids.includes(tool)) return { tool: ids[0] ?? "", group: null };
  return { tool, group: group.join("/") || null };
}

/** The fragment of an address: `#danbooru-nhanced`, `#danbooru-nhanced/saved-searches`. */
export function hashOf({ tool, group }: Address): string {
  return `#${group ? `${tool}/${group}` : tool}`;
}

/** The id of a group's element: what the address names it by, `<tool>/<group>`. */
export function groupElementId(tool: string, group: string): string {
  return `${tool}/${group}`;
}

/**
 * Where the page is, as its address says it, and what takes the page
 * elsewhere. The address is followed as it changes (`hashchange`: another
 * tool's gear sends an open options page to its tool, `showSection`); a move
 * made on the page takes the address's place (`replaceState`), as the app's
 * links to its Settings page's sections do, so that Back leaves the page.
 * Every move counts (`visit`), one to where the page is already as well: a
 * link to the group on screen goes to it again.
 */
export function useAddress(ids: readonly string[]): Address & {
  visit: number;
  go: (to: Address) => void;
} {
  const [hash, setHash] = useState(() => location.hash);
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    const heard = () => {
      setHash(location.hash);
      setVisit((count) => count + 1);
    };
    window.addEventListener("hashchange", heard);
    return () => window.removeEventListener("hashchange", heard);
  }, []);
  const go = useCallback((to: Address) => {
    history.replaceState(history.state, "", hashOf(to));
    setHash(location.hash);
    setVisit((count) => count + 1);
  }, []);
  return { ...addressOf(hash, ids), visit, go };
}

/** A group of the tool shown that the sidebar lists: one with a heading. */
export type ShownGroup = {
  /** Its name among the tool's groups, which does not change with what it shows. */
  id: string;
  /** What the sidebar calls it. */
  label: string;
  element: HTMLElement;
};

/**
 * The groups the page shows, in the page's order, as each says itself while
 * it is drawn: a group the page gains (Media Toolkit's sites, once they are
 * listed) is listed, and one it loses is not.
 */
export type ShownGroups = {
  get: () => readonly ShownGroup[];
  subscribe: (heard: () => void) => () => void;
  /** Say a group, or say it again as it changed. Gives back what takes it back. */
  show: (group: ShownGroup) => () => void;
};

const inPageOrder = (a: ShownGroup, b: ShownGroup) =>
  a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING
    ? -1
    : 1;

export function shownGroups(): ShownGroups {
  let shown: readonly ShownGroup[] = [];
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const heard of listeners) heard();
  };
  return {
    get: () => shown,
    subscribe(heard) {
      listeners.add(heard);
      return () => listeners.delete(heard);
    },
    show(group) {
      shown = [...shown.filter((other) => other.id !== group.id), group].sort(
        inPageOrder,
      );
      tell();
      return () => {
        if (!shown.includes(group)) return;
        shown = shown.filter((other) => other !== group);
        tell();
      };
    },
  };
}

/** What the page's parts share of it. */
export type OptionsPage = Address & {
  /** How many moves the page has made, by its address or on it. */
  visit: number;
  /** Go to a tool's page, at one of its groups or at its top. */
  go: (to: Address) => void;
  groups: ShownGroups;
  /** The groups folded, which the page has read before it draws a tool's page. */
  folding: Folding;
};

/** The options page, for its parts; none in the popup and in a tool's own tests. */
export const OptionsPageContext = createContext<OptionsPage | null>(null);

export function useOptionsPage(): OptionsPage | null {
  return useContext(OptionsPageContext);
}

/** The groups the page shows, for the sidebar. */
export function useShownGroups(groups: ShownGroups): readonly ShownGroup[] {
  return useSyncExternalStore(groups.subscribe, groups.get);
}

/**
 * The part of the window a group is on screen in: its top 30 %, as the app's
 * Settings page marks its sections (`useSectionOnScreen`). The first group
 * that reaches into it is the one on screen, so that a group that was gone
 * to, which is then at the top, is that one however short it is.
 */
const ON_SCREEN = "0px 0px -70% 0px";

/**
 * Which of `groups` is on screen as the page is scrolled: the first that
 * reaches into the top of the window. Above the first, as at the top of the
 * page, it is the first, and so it is until the browser has said which
 * reach there.
 */
export function useGroupOnScreen(groups: readonly ShownGroup[]): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    if (groups.length === 0) return undefined;
    const reaching = new Set<Element>();
    const pick = () =>
      setCurrent(
        (groups.find((group) => reaching.has(group.element)) ?? groups[0])?.id ?? null,
      );
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) reaching.add(entry.target);
          else reaching.delete(entry.target);
        }
        pick();
      },
      { rootMargin: ON_SCREEN },
    );
    for (const group of groups) observer.observe(group.element);
    return () => observer.disconnect();
  }, [groups]);
  return groups.some((group) => group.id === current)
    ? current
    : (groups[0]?.id ?? null);
}

/** Whether something holds the page still, as an open sheet does: its overflow is hidden. */
function held(): boolean {
  return [document.documentElement, document.body].some((element) =>
    /hidden|clip/.test(getComputedStyle(element).overflowY),
  );
}

/**
 * Scroll the window to `top`, once nothing holds it still. The sidebar's
 * sheet, in a narrow window, holds the page while it is open, and puts back
 * where the page was once it has closed, which would undo a move asked for as
 * it closes. Smoothly where `smooth`, unless the system asks for less motion.
 */
export function scrollPageTo(top: () => number, smooth: boolean): void {
  const scroll = () =>
    window.scrollTo({
      top: top(),
      behavior: smooth && !lessMotion() ? "smooth" : "auto",
    });
  if (!held()) {
    scroll();
    return;
  }
  const watching = new MutationObserver(() => {
    if (held()) return;
    watching.disconnect();
    scroll();
  });
  for (const element of [document.documentElement, document.body])
    watching.observe(element, { attributes: true });
}
