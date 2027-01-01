// Where a mark stands on the page: on the first line of its title, before
// the words, which make room for it (`text-indent`), and out of the flow, so
// that nothing but the title's own words moves. It is beside the title's
// link and not in it, as a mark may be a button.
//
// A mark comes once what is kept is read, or later, and moves no row of a
// list: a title that would need a line more for it keeps the lines it had,
// and ends in "…", whole as its tip.

/** What a mark keeps free between itself and the title, in px. */
const GAP = 8;

type Fitted = {
  title: HTMLElement;
  mark: HTMLElement;
  /** Whether the title keeps its height, and is cut rather than given a line more. */
  keepHeight: boolean;
};

/** A title as it is without a mark, and the mark's own size and place. */
type Measured = Fitted & {
  height: number;
  lines: number;
  /** The middle of the title's first line, in the window. */
  middle: number;
  own: DOMRect;
};

export function createFitter() {
  const fitted = new Map<HTMLElement, Fitted>();
  let waiting: Fitted[] = [];

  const clear = ({ title, mark }: Fitted) => {
    title.classList.remove("nexh-marked", "nexh-cut");
    title.style.removeProperty("--nexh-room");
    title.style.removeProperty("--nexh-lines");
    mark.style.translate = "none";
  };

  /** Fit all of `these`, the page's layout asked for twice, however many they are. */
  const fit = (these: readonly Fitted[]) => {
    for (const each of these) clear(each);
    const measured = these.map(measure);
    for (const { title, own } of measured) {
      title.style.setProperty("--nexh-room", `${Math.ceil(own.width) + GAP}px`);
      title.classList.add("nexh-marked");
    }
    const after = measured.map(({ title }) => ({
      box: title.getBoundingClientRect(),
      words: wordsOf(title)[0],
    }));
    measured.forEach(({ title, mark, keepHeight, height, lines, middle, own }, at) => {
      const { box, words } = after[at] ?? {};
      if (!box || !words) return;
      // Right before the words, which a view centres; at the title's edge
      // where the first of them had no room left beside the mark.
      const left = Math.max(box.left, words.left - GAP - Math.ceil(own.width));
      mark.style.translate = `${left - own.left}px ${middle - own.height / 2 - own.top}px`;
      if (!keepHeight || box.height <= height + 1) return;
      title.style.setProperty("--nexh-lines", String(lines));
      title.classList.add("nexh-cut");
    });
  };

  // Another width breaks the titles' lines elsewhere.
  window.addEventListener("resize", () => fit([...fitted.values()]));

  return {
    add(
      title: HTMLElement,
      mark: HTMLElement,
      { keepHeight }: { keepHeight: boolean },
    ) {
      const each = { title, mark, keepHeight };
      if (keepHeight && !title.title) title.title = title.textContent.trim();
      fitted.set(title, each);
      waiting.push(each);
    },
    remove(title: HTMLElement) {
      const each = fitted.get(title);
      if (each) clear(each);
      fitted.delete(title);
    },
    /** Fit what was added since the last time. */
    fitNew() {
      if (waiting.length) fit(waiting);
      waiting = [];
    },
  };
}

/** The boxes of the title's words, one for each line or part of one. */
function wordsOf(title: HTMLElement): DOMRect[] {
  const words = document.createRange();
  words.selectNodeContents(title);
  return [...words.getClientRects()];
}

function measure(each: Fitted): Measured {
  const words = wordsOf(each.title);
  const [first] = words;
  return {
    ...each,
    height: each.title.getBoundingClientRect().height,
    lines: new Set(words.map(({ top }) => Math.round(top))).size,
    middle: first ? (first.top + first.bottom) / 2 : 0,
    own: each.mark.getBoundingClientRect(),
  };
}
