// The share button on an artwork's page of pixiv, right after pixiv's heart:
// drawn as pixiv draws the heart (`lookOf`), with Twitter nHanced's share
// icon. pixiv goes from page to page without a load, and draws a page as it
// comes, so a `MutationObserver` gives the button to the work the page
// shows as the heart is drawn, and follows the work in the address as it
// changes (`/artworks/<id>`, under a language too).
//
// It is pressed where pixiv says the work is bookmarked (`stateOf`), asked as
// a work is first shown, again once the tool's own steps are through, and
// again where pixiv's heart turns, bookmarked or not by hand.
//
// A click on a button that is not pressed copies the work's link at once,
// in the click, as the clipboard wants the click's activation, then
// bookmarks the work, by a click on pixiv's heart beside it, which then shows
// it (`pressHeart`), and follows the artist (`share`); one on a pressed
// button takes the bookmark back (`undo`), and copies nothing. Each step, and
// what came of it, is said in the tool's toast.
import { h, iconElement } from "@/page/h";
import { SHARE_ICON } from "../../twitter-nhanced/icon";
import { workLink } from "../link";
import type { Settings } from "../settings";
import { fellShort, sharedWords, UNDER_WAY, undoneWords } from "../words";
import { blockOf, heartIsFull, heartOf, lookOf, shownWork } from "./pixiv";
import { pressHeart, share, stateOf, TIMES, type Times, undo } from "./steps";
import { say, sayStep } from "./toast";

const BUTTON = "pnx-share-button";

/** What a click on the button will do, for its name and its tip. */
export function labelOf(
  pressed: boolean,
  follows: boolean,
  artist: string | null,
): string {
  if (pressed) return "Take back the bookmark";
  return follows
    ? `Copy the link, bookmark and follow ${artist ?? "the artist"}`
    : "Copy the link and bookmark";
}

/** A work as pixiv said it was: bookmarked or not, and its artist. */
type State = { bookmarked: boolean; artist: string | null };

export type ShareButton = {
  /** Draw the button again, as the settings changed. */
  refresh: () => void;
  /** Stop giving the button to the page: a test's. */
  stop: () => void;
};

/**
 * Give the artwork's page in `root` the share button, now and as pixiv draws
 * it. `kept` is the settings as they are now, which the caller keeps current.
 */
export function installShareButton({
  kept,
  root = document,
  copy = (text) => navigator.clipboard.writeText(text),
  read = (id) => stateOf(document, id),
  times = TIMES,
}: {
  kept: Settings;
  root?: Document | HTMLElement;
  /** Put the link on the clipboard: the browser's, or a test's. */
  copy?: (text: string) => Promise<void>;
  /** What pixiv says of a work now: the page's asks of it, or a test's. */
  read?: (id: string) => Promise<State | null>;
  times?: Times;
}): ShareButton {
  /**
   * What pixiv said of each work shown, while the page is open: null where it
   * said nothing, which is not asked again until the heart turns or a click.
   */
  const states = new Map<string, State | null>();
  /** The works whose state is being asked. */
  const reading = new Set<string>();
  /** The works the tool's steps are working on. */
  const busy = new Set<string>();
  /** Whether pixiv's heart of each work was last seen full, to ask again as it turns. */
  const hearts = new Map<string, boolean>();

  const ask = (id: string) => {
    if (reading.has(id)) return;
    reading.add(id);
    void read(id)
      .then(
        (state) => states.set(id, state),
        () => states.set(id, null),
      )
      .finally(() => {
        reading.delete(id);
        scan();
      });
  };

  const render = (button: HTMLButtonElement, id: string) => {
    const state = states.get(id);
    const pressed = !!state?.bookmarked;
    button.dataset.work = id;
    if (button.getAttribute("aria-pressed") !== String(pressed)) {
      button.setAttribute("aria-pressed", String(pressed));
      button.classList.toggle("pnx-pressed", pressed);
    }
    const words = labelOf(pressed, kept.follow, state?.artist ?? null);
    if (button.getAttribute("aria-label") !== words) {
      button.setAttribute("aria-label", words);
      button.title = words;
    }
    if (busy.has(id)) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
  };

  const clicked = async (button: HTMLButtonElement) => {
    const id = button.dataset.work;
    if (!id || busy.has(id)) return;
    const pressed = button.getAttribute("aria-pressed") === "true";
    // At once, in the click: the clipboard takes it only while the click counts.
    const copied = pressed ? null : copy(workLink(kept.linkHost, id));
    busy.add(id);
    render(button, id);
    try {
      if (!copied) {
        sayStep(UNDER_WAY.undo);
        const undone = await undo(document, id, times);
        say(undoneWords(undone), { failed: fellShort(undone) });
        return;
      }
      try {
        await copied;
      } catch {
        say("The link could not be copied, so nothing else was done.", {
          failed: true,
        });
        return;
      }
      sayStep(UNDER_WAY.share());
      const shared = await share(
        document,
        id,
        {
          follows: kept.follow,
          press: pressHeart(document, id),
          onFollow: (artist) => sayStep(UNDER_WAY.follow(artist)),
        },
        times,
      );
      say(sharedWords(shared), { failed: fellShort(shared) });
    } finally {
      busy.delete(id);
      // What the steps did, as pixiv says it now.
      ask(id);
    }
  };

  /** The page's button, drawn right after the heart's block where it has none yet. */
  const buttonFor = (heart: HTMLElement): HTMLButtonElement | null => {
    const block = blockOf(heart);
    if (!block) return null;
    const bar = block === heart ? heart.parentElement : block.parentElement;
    const drawn = bar?.querySelector<HTMLButtonElement>(`.${BUTTON}`);
    if (drawn) return drawn;

    const look = lookOf(heart);
    const button = h(
      "button",
      {
        type: "button",
        class: `${look.button} ${BUTTON}`.trim(),
        "aria-pressed": "false",
        on: {
          click: (event) => {
            // pixiv's page would take a click in its bar as its own.
            event.preventDefault();
            event.stopPropagation();
            void clicked(button);
          },
        },
      },
      h("span", { class: "pnx-share-face" }, iconElement(SHARE_ICON, "pnx-icon")),
    );
    if (look.colour) button.style.setProperty("--pnx-grey", look.colour);
    block.after(h("div", { class: `${look.block} pnx-share`.trim() }, button));
    return button;
  };

  const scan = () => {
    // pixiv may write `<html>`'s classes again: the tool's rules are under its own.
    document.documentElement.classList.add("pnx-ui");
    const id = shownWork(document.location);
    for (const button of root.querySelectorAll<HTMLButtonElement>(`.${BUTTON}`)) {
      // A button of a work no longer shown, where pixiv kept the bar.
      if (button.dataset.work !== id) button.closest(".pnx-share")?.remove();
    }
    if (!id) return;
    const heart = heartOf(root, id);
    if (!heart) return;
    const full = heartIsFull(heart);
    // pixiv's heart turned: the owner bookmarked it by hand, or took it back.
    if (hearts.has(id) && hearts.get(id) !== full && !busy.has(id)) ask(id);
    hearts.set(id, full);
    if (!states.has(id)) ask(id);
    const button = buttonFor(heart);
    if (button) render(button, id);
  };

  const observer = new MutationObserver(scan);
  observer.observe(root instanceof Document ? root.documentElement : root, {
    childList: true,
    subtree: true,
  });
  scan();
  return { refresh: scan, stop: () => observer.disconnect() };
}
