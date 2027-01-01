// Where the owner left off in the feed of followed artists (#108): the works
// seen in an earlier visit are dimmed, the first of them says when that was,
// and a count beside the feed's tabs says how many are new; and the preview
// says once that it goes past the last new one.
//
// pixiv draws the list, and draws it anew, so nothing is put between its
// works: a work's block gets an attribute, which the style sheet draws, and
// they are set again with each change of the page (`scan`).
//
// A work is seen once half of its thumbnail was in the window, with the tab
// shown and the preview not over it, or once the preview showed it. Nothing
// is kept or drawn signed out, in a private window, or with the setting off.
import { h } from "@/page/h";
import {
  createRecorder,
  getSeen,
  getVisit,
  type Visit,
  VISIT_GOES_ON,
  visitAt,
  watchRecord,
} from "../../seen";
import type { Settings } from "../../settings";
import { pageData } from "../pixiv";
import { pageOf, workOf } from "../preview/list";
import { stepToast } from "../toast";
import { feedOf, type Listed, listed, tabsOf } from "./feed-page";
import { type Count, countWords, LAST_NEW, markWords } from "./words";

/** On the block of an old work. */
export const OLD = "data-pnx-old";
/** On the block of the page's first old work: what the mark there says. */
export const MARK = "data-pnx-mark";
/** On it too, where the mark's words have to end with the work: it is the last of its row. */
const MARK_END = "data-pnx-mark-end";
/** The count beside the tabs. */
const COUNT = "pnx-new";

/** How much of a thumbnail has to be in the window for its work to be seen. */
const IN_WINDOW = 0.5;

/** How far the mark's words may go beyond the work they stand over, in px. */
const MARK_ROOM = 60;

/** What the owner does in looking at the feed. */
const LOOKS = ["scroll", "wheel", "pointermove", "pointerdown", "keydown"] as const;

export type Feed = {
  /** The settings changed: show where the owner left off, or nothing. */
  refresh(): void;
  /** The preview closed: what is in the window is seen again. */
  uncovered(): void;
  /** The preview shows the work `id`, gone on to from the work `from` where that is the one before it. */
  showed(id: string, from: string | null): Promise<void>;
};

/** What a page of the feed holds: the works before its first old one, and that one. */
type Page = { fresh: string[]; old: string | null };

export function installFeed({
  kept,
  covered,
  privateWindow = false,
  recorder = createRecorder(),
  signal,
}: {
  /** The settings as they are now, which the caller keeps current. */
  kept: Pick<Settings, "leftOff">;
  /** Whether the preview is over the page. */
  covered: () => boolean;
  /** Whether the page is in a private window, of which nothing is kept. */
  privateWindow?: boolean;
  recorder?: ReturnType<typeof createRecorder>;
  /** Takes the listeners on the page away once it is aborted: a test's. */
  signal?: AbortSignal;
}): Feed {
  let on = false;
  /** Counts the turning on and off: what was read before counts no more. */
  let turn = 0;
  /** The visit as it is kept, and whether this page has looked at the feed in it. */
  let visit: Visit | null = null;
  let looking = false;
  /** The visit each work was first seen in, or null for one not seen; none for one not read yet. */
  const seenIn = new Map<string, number | null>();
  /** The thumbnails in the window. */
  const inWindow = new Set<HTMLAnchorElement>();
  let watched = new Set<HTMLAnchorElement>();
  /** The pages seen in this tab in this visit, of the feed `of`. */
  let pages = { of: "", at: new Map<number, Page>() };
  /** The list that was counted last, and the page it was of. */
  let counted = { address: "", ids: "" };
  /** Whether the preview has said that the new works end. */
  let said = false;
  let count: HTMLElement | null = null;
  let scheduled = false;

  const isOld = (id: string) => {
    const seen = seenIn.get(id);
    return !!visit && typeof seen === "number" && seen !== visit.began;
  };

  // ---- What is seen ---------------------------------------------------------

  function see(id: string) {
    if (!visit || !looking || seenIn.get(id) !== null) return;
    seenIn.set(id, visit.began);
    recorder.see(id, visit.began);
  }

  /** What is in the window now is seen, where the owner can see it. */
  function lookAround() {
    if (!on || document.visibilityState !== "visible" || covered()) return;
    for (const link of inWindow) {
      const id = link.isConnected ? workOf(link) : null;
      if (id) see(id);
    }
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting, intersectionRatio } of entries) {
        const link = target as HTMLAnchorElement;
        if (isIntersecting && intersectionRatio >= IN_WINDOW) inWindow.add(link);
        else inWindow.delete(link);
      }
      lookAround();
    },
    { threshold: IN_WINDOW },
  );

  function watch(works: readonly Listed[]) {
    const now = new Set(works.map(({ link }) => link));
    for (const link of watched)
      if (!now.has(link)) {
        observer.unobserve(link);
        inWindow.delete(link);
      }
    for (const link of now) if (!watched.has(link)) observer.observe(link);
    watched = now;
  }

  /** The owner looks at the feed: this visit goes on, or a new one begins. */
  function look() {
    if (!on || document.visibilityState !== "visible" || !feedOf(document.location))
      return;
    const before = visit?.began;
    visit = visitAt(visit, Date.now());
    recorder.look(visit);
    if (looking && visit.began === before) return;
    looking = true;
    begin();
  }

  /** Another visit than the one shown: count and draw anew. */
  function begin() {
    pages.at.clear();
    counted = { address: "", ids: "" };
    said = false;
    void scan();
  }

  /** The page is left, or put away: that is the last look at it, unless it lay there unused. */
  function leave() {
    if (!on || !visit || !looking) return;
    const now = Date.now();
    if (feedOf(document.location) && now - visit.last < VISIT_GOES_ON) {
      visit = visitAt(visit, now);
      recorder.look(visit);
    }
    void recorder.flush();
  }

  // ---- What is shown --------------------------------------------------------

  function put(element: Element, name: string, value: string | null) {
    if (value === null) element.removeAttribute(name);
    else if (element.getAttribute(name) !== value) element.setAttribute(name, value);
  }

  function undraw(but: ReadonlySet<Element> = new Set()) {
    for (const block of document.querySelectorAll(`[${OLD}]`)) {
      if (but.has(block)) continue;
      for (const name of [OLD, MARK, MARK_END]) block.removeAttribute(name);
    }
  }

  function clear() {
    watch([]);
    undraw();
    count?.remove();
  }

  function drawWorks(works: readonly Listed[], before: number) {
    const old = works.filter(({ id }) => isOld(id));
    undraw(new Set(old.map(({ block }) => block)));
    for (const [at, { block }] of old.entries()) {
      put(block, OLD, "");
      put(block, MARK, at ? null : markWords(before, Date.now()));
      const edge = block.parentElement?.getBoundingClientRect().right ?? 0;
      const last = !at && block.getBoundingClientRect().right + MARK_ROOM > edge;
      put(block, MARK_END, last ? "" : null);
    }
  }

  /** How many works are new, by the pages of the feed seen in this tab. */
  function countNew(): Count {
    const fresh = new Set<string>();
    const numbers = [...pages.at.keys()].toSorted((a, b) => a - b);
    for (const [at, number] of numbers.entries()) {
      const page = pages.at.get(number) as Page;
      for (const id of page.fresh) fresh.add(id);
      // Exact only where no page before it is missing.
      if (page.old !== null) return { fresh: fresh.size, more: number !== at + 1 };
    }
    return { fresh: fresh.size, more: true };
  }

  /** Take down the page's works, unless pixiv has still to draw those of the address. */
  function takeDown(works: readonly Listed[]) {
    const of = feedOf(document.location) ?? "";
    const number = pageOf(document.location);
    const address = `${of} ${number}`;
    const ids = works.map(({ id }) => id).join(" ");
    if (!ids || (address !== counted.address && ids === counted.ids)) return;
    counted = { address, ids };
    if (pages.of !== of) pages = { of, at: new Map() };
    const first = works.findIndex(({ id }) => isOld(id));
    pages.at.set(number, {
      fresh: works.slice(0, first === -1 ? undefined : first).map(({ id }) => id),
      old: works[first]?.id ?? null,
    });
  }

  function drawCount(works: readonly Listed[], before: number) {
    const words = countWords(countNew(), before, Date.now());
    if (!words) {
      count?.remove();
      return;
    }
    count ??= h("span", { class: COUNT });
    if (count.textContent !== words) count.textContent = words;
    count.classList.toggle("pnx-none", words.startsWith("Nothing"));
    const tabs = tabsOf();
    const list = works[0]?.block.parentElement;
    if (tabs) {
      if (count.parentElement !== tabs) tabs.append(count);
    } else if (list && count.nextElementSibling !== list) list.before(count);
  }

  /** Read the page, and show what there is to show of it. */
  async function scan(): Promise<void> {
    scheduled = false;
    if (!on || !looking) return;
    if (!feedOf(document.location)) {
      clear();
      return;
    }
    const works = listed();
    watch(works);
    const unread = works.map(({ id }) => id).filter((id) => !seenIn.has(id));
    if (unread.length) {
      const now = turn;
      const read = await getSeen(unread);
      if (now !== turn) return;
      for (const [id, seen] of read) if (!seenIn.has(id)) seenIn.set(id, seen);
      // pixiv may have drawn another list meanwhile.
      return scan();
    }
    lookAround();
    if (!visit || visit.before === null) {
      undraw();
      count?.remove();
      return;
    }
    drawWorks(works, visit.before);
    takeDown(works);
    drawCount(works, visit.before);
  }

  /** Once for all that pixiv changes at a time. */
  function schedule() {
    if (!on || scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => void scan().catch(() => undefined));
  }

  // ---- On and off -----------------------------------------------------------

  const page = new MutationObserver(schedule);

  async function start() {
    on = true;
    const now = ++turn;
    const read = await getVisit().catch(() => null);
    if (now !== turn) return;
    visit = read;
    page.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["href"],
    });
    look();
  }

  /** Nothing of this visit counts here any more: it was forgotten, or the setting was turned off. */
  function reset() {
    turn++;
    recorder.drop();
    visit = null;
    looking = false;
    seenIn.clear();
    pages.at.clear();
    clear();
  }

  function stop() {
    on = false;
    page.disconnect();
    reset();
  }

  const unwatch = watchRecord(({ seen, visit: heard }) => {
    if (!on) return;
    if (heard === null) {
      reset();
      return;
    }
    for (const [id, value] of seen) if (seenIn.has(id)) seenIn.set(id, value);
    if (!heard || (visit && heard.began < visit.began)) return;
    const another = heard.began !== visit?.began;
    if (!another && heard.last <= (visit?.last ?? 0)) return;
    visit = heard;
    recorder.adopt(heard);
    if (another && looking) begin();
  });

  for (const name of LOOKS)
    window.addEventListener(name, look, { capture: true, passive: true, signal });
  window.addEventListener("resize", schedule, { signal });
  window.addEventListener("pagehide", leave, { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.visibilityState === "hidden") leave();
      else {
        look();
        lookAround();
      }
    },
    { signal },
  );
  signal?.addEventListener("abort", () => {
    unwatch();
    stop();
    observer.disconnect();
  });

  return {
    refresh() {
      const wanted =
        kept.leftOff && !privateWindow && pageData(document)?.signedIn === true;
      if (wanted === on) return;
      if (wanted) void start();
      else stop();
    },
    uncovered: lookAround,
    async showed(id, from) {
      if (!on || !looking || !feedOf(document.location)) return;
      await scan();
      see(id);
      if (said || !from || !visit || visit.before === null) return;
      const first = [...pages.at].toSorted(([a], [b]) => a - b);
      const end = first.find(([, { old }]) => old !== null)?.[1].old;
      if (id !== end || isOld(from)) return;
      said = true;
      stepToast().end(LAST_NEW);
    },
  };
}
