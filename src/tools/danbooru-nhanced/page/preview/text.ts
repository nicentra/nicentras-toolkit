// The text of the picture the preview shows (#111), which Danbooru's users
// translated, and its artist's words, laid over the picture by the button
// "Text" and R. Each note has its place marked where Danbooru has it. Where
// all the words fit beside their places, they stand there; where they do not,
// the places are numbered, and the words stand in a panel at the picture's
// side or below it, in the same order, and beside a place as the pointer
// rests on it. The panel has the artist's words too. What lies over the
// picture takes no click, and the panel never lies over it: the picture makes
// room. How the words are read is `words.ts`'s, where all stands
// `text-layout.ts`'s.
import { Languages } from "lucide";
import { h, icon } from "../h";
import type { Note, Post } from "./post";
import {
  placeOf,
  type Rect,
  type Shape,
  type Size,
  type Spot,
  spotOf,
  type Stage,
  wordsAt,
  wordsBeside,
} from "./text-layout";
import { fromDtext, fromHtml } from "./words";

/** The widths a note's words are tried in beside their place, in px, the best first. */
const WORDS = [220, 160, 300];
/** The widths the panel is tried in, in px, the best first: one column of notes, two, three, four. */
const PANEL = [330, 560, 820, 1080];

export type PictureText = {
  /** The button of the preview's bar, hidden where the post has no text. */
  readonly button: HTMLButtonElement;
  /** What lies over the stage: the places with their words, and the panel. */
  readonly parts: readonly HTMLElement[];
  /** The post that is shown: undefined while it is not read yet. */
  turnTo(post: Post | undefined): void;
  /**
   * Lay it over the picture, or take it away where `on` is false. `place`
   * fits the picture of the size `original` into the stage as it is now,
   * which is done again where the panel takes room, and says where it is.
   */
  arrange(on: boolean, original: Size, place: () => Rect): void;
};

/** What is drawn of a note. */
type Drawn = { note: Note; place: HTMLElement; words: HTMLElement; row: HTMLElement };

const put = (element: HTMLElement, rect: Rect) => {
  element.style.left = `${rect.x}px`;
  element.style.top = `${rect.y}px`;
  element.style.width = `${rect.width}px`;
  element.style.height = `${rect.height}px`;
};

export function createPictureText({
  stage,
  controls,
  onToggle,
}: {
  /** What the picture is in, which the text is laid over. */
  stage: HTMLElement;
  /** The preview's buttons on the stage, which no words cover. */
  controls: readonly HTMLElement[];
  onToggle: () => void;
}): PictureText {
  const count = h("span", { class: "dbx-lb-tags-count" });
  const button = h(
    "button",
    {
      type: "button",
      class: "dbx-lb-btn dbx-lb-text-btn",
      title: "Text (R)",
      "aria-pressed": "false",
      hidden: true,
      on: { click: onToggle },
    },
    [icon(Languages), "Text", count],
  );
  const layer = h("div", { class: "dbx-lb-notes", hidden: true });
  const list = h("ol", { class: "dbx-lb-note-list" });
  const inPicture = h("section", { class: "dbx-lb-in-picture" }, [
    h("h3", { class: "dbx-lb-tag-heading", text: "Text in the picture" }),
    list,
  ]);
  const artist = h("section", { class: "dbx-lb-commentary" });
  const panel = h(
    "div",
    {
      class: "dbx-lb-words",
      role: "group",
      "aria-label": "The picture’s text",
      hidden: true,
    },
    [inPicture, artist],
  );

  let post: Post | undefined;
  let drawn: Drawn[] = [];
  /** The places as they are shown, where the words stand in the panel: what the pointer may rest on. */
  let numbered: Rect[] = [];

  function turnTo(next: Post | undefined) {
    if (next === post) return;
    post = next;
    drawn = (next?.notes ?? []).flatMap((note) => {
      const nodes = fromHtml(note.body);
      if (!nodes) return [];
      return {
        note,
        place: h("div", { class: "dbx-lb-note" }),
        row: h("li", {}, [
          h(
            "div",
            {},
            nodes.map((node) => node.cloneNode(true)),
          ),
        ]),
        words: h("div", { class: "dbx-lb-note-words" }, nodes),
      };
    });
    drawn.forEach(({ place, row }, at) => {
      const number = String(at + 1);
      place.append(h("span", { class: "dbx-lb-note-number", text: number }));
      row.prepend(h("span", { class: "dbx-lb-note-number", text: number }));
    });
    layer.replaceChildren(
      ...drawn.map(({ place }) => place),
      ...drawn.map(({ words }) => words),
    );
    list.replaceChildren(...drawn.map(({ row }) => row));
    panel.scrollTop = 0;

    const title = fromDtext(next?.commentary?.title ?? "");
    const text = fromDtext(next?.commentary?.text ?? "");
    artist.hidden = !title && !text;
    artist.replaceChildren(
      h("h3", {
        class: "dbx-lb-tag-heading",
        text: next?.commentary?.translated
          ? "Artist’s words, translated"
          : "Artist’s words",
      }),
      ...(title ? [h("div", { class: "dbx-lb-commentary-title" }, title)] : []),
      ...(text ? [h("div", {}, text)] : []),
    );
    count.textContent = drawn.length ? String(drawn.length) : "";
    button.hidden = !drawn.length && artist.hidden;
  }

  /** Give the panel this much of the stage, beside or below the picture. */
  function room(padding: Stage["padding"] | null, spot?: Spot) {
    stage.style.paddingRight =
      padding && spot?.right ? `${padding.right + spot.right}px` : "";
    stage.style.paddingBottom =
      padding && spot?.bottom ? `${padding.bottom + spot.bottom}px` : "";
  }

  /** The stage without the panel's room. */
  function measured(): Stage {
    room(null);
    const style = getComputedStyle(stage);
    const px = (value: string) => Number.parseFloat(value) || 0;
    return {
      width: stage.clientWidth,
      height: stage.clientHeight,
      padding: {
        top: px(style.paddingTop),
        right: px(style.paddingRight),
        bottom: px(style.paddingBottom),
        left: px(style.paddingLeft),
      },
    };
  }

  /** Show the panel where it leaves the picture largest, with the notes' words or without them. */
  function showPanel(original: Size, at: Stage, withNotes: boolean): Rect {
    inPicture.hidden = !withNotes;
    panel.hidden = false;
    panel.style.height = "";
    const most = at.width - at.padding.left - at.padding.right;
    const shapes = PANEL.filter((width) => width <= most);
    const heights = new Map<number, number>();
    for (const width of shapes.length ? shapes : [most]) {
      panel.style.width = `${width}px`;
      heights.set(width, panel.offsetHeight);
    }
    const sides: Shape["side"][] = ["right", "below"];
    const spot = spotOf(
      original,
      at,
      [...heights].flatMap(([width, height]) =>
        sides.map((side) => ({ side, width, height })),
      ),
    );
    room(at.padding, spot);
    put(panel, spot.panel);
    return spot.panel;
  }

  const sizeOf = (element: HTMLElement): Size => {
    const { width, height } = element.getBoundingClientRect();
    return { width: Math.ceil(width), height: Math.ceil(height) };
  };

  /** The sizes each note's words may stand in. */
  function sizes(): Size[][] {
    const all: Size[][] = drawn.map(() => []);
    for (const width of WORDS) {
      for (const { words } of drawn) {
        words.hidden = false;
        words.removeAttribute("style");
        words.style.maxWidth = `${width}px`;
      }
      drawn.forEach(({ words }, at) => all[at]?.push(sizeOf(words)));
    }
    return all;
  }

  function showWords(words: HTMLElement, rect: Rect) {
    words.removeAttribute("style");
    put(words, rect);
    words.hidden = false;
  }

  /** Where the preview's buttons are, of those that are shown. */
  function controlsAt(): Rect[] {
    const from = stage.getBoundingClientRect();
    return controls
      .filter((control) => !control.hidden)
      .map((control) => {
        const { x, y, width, height } = control.getBoundingClientRect();
        return { x: x - from.x, y: y - from.y, width, height };
      });
  }

  function arrange(on: boolean, original: Size, place: () => Rect) {
    const shown = on && !!post && !button.hidden;
    button.setAttribute("aria-pressed", String(on));
    layer.hidden = !shown || !drawn.length;
    panel.hidden = true;
    numbered = [];
    const at = measured();
    if (!shown) {
      place();
      return;
    }
    const placesOn = (picture: Rect) =>
      drawn.map(({ note }) => placeOf(note, original, picture));

    const taken = artist.hidden ? [] : [showPanel(original, at, false)];
    let places = placesOn(place());
    const beside = drawn.length
      ? wordsBeside(places, sizes(), at, [...taken, ...controlsAt()])
      : [];
    if (!beside) {
      showPanel(original, at, true);
      places = placesOn(place());
      numbered = places;
    }
    layer.classList.toggle("dbx-numbered", !beside);
    drawn.forEach((one, index) => {
      put(one.place, places[index] as Rect);
      const words = beside?.[index];
      if (words) showWords(one.words, words);
      else one.words.hidden = true;
    });
  }

  /** Show the words of the place the pointer is on, the smallest where several are, beside it. */
  function point(x: number, y: number) {
    const on = numbered
      .map((rect, at) => ({ rect, at }))
      .filter(
        ({ rect }) =>
          x >= rect.x &&
          x <= rect.x + rect.width &&
          y >= rect.y &&
          y <= rect.y + rect.height,
      )
      .toSorted((a, b) => a.rect.width * a.rect.height - b.rect.width * b.rect.height)
      .at(0);
    drawn.forEach(({ words }, at) => {
      if (at !== on?.at) {
        words.hidden = true;
        return;
      }
      if (!words.hidden) return;
      words.removeAttribute("style");
      words.style.maxWidth = `${WORDS.at(-1)}px`;
      words.hidden = false;
      showWords(
        words,
        wordsAt(on.rect, sizeOf(words), {
          width: stage.clientWidth,
          height: stage.clientHeight,
        }),
      );
    });
  }
  // The places take no pointer, as the picture under them keeps its clicks
  // (a video's controls): the stage says where the pointer is.
  stage.addEventListener("pointermove", (event) => {
    if (!numbered.length || event.pointerType !== "mouse") return;
    const from = stage.getBoundingClientRect();
    const overPanel = event.target instanceof Node && panel.contains(event.target);
    if (overPanel) point(-1, -1);
    else point(event.clientX - from.x, event.clientY - from.y);
  });
  stage.addEventListener("pointerleave", () => {
    if (numbered.length) point(-1, -1);
  });

  return { button, parts: [layer, panel], turnTo, arrange };
}
