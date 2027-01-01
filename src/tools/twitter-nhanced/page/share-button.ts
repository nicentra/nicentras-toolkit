// The share button in each post's bar on X, right before the group at the
// bar's right end (Grok, the bookmark and "Share post" in a list, "Share post"
// alone on a post's own page): drawn as X draws the bar's buttons (`lookOf`),
// with lucide's icon at the size of X's. It is at the end of the last of the
// bar's columns (`lastColumnOf`), in the room that is free there, so that X's
// buttons stand where X puts them; where that is too little, as in the narrow
// panel beside a picture, the column takes what the button needs and X's
// others give way by as much (`page.css`). It is always shown. X draws posts
// as one scrolls, so a `MutationObserver` gives the button to each bar as it
// comes, once. Its state is X's: pressed where the post is both liked and
// reposted, read again whenever X turns either button, so that a like given
// by hand shows.
//
// A click on a button that is not pressed copies the post's link at once,
// in the click, as the clipboard wants the click's activation, then likes,
// reposts and follows (`share`); one on a pressed button takes the like and
// the repost back (`undo`), and copies nothing. Each step, and what came of
// it, is said in the tool's toast.
//
// What it reads of each bar is also written down (#81, `record.ts`): the
// post liked, retweeted, or neither, for Danbooru nHanced's preview. Once
// the tool's own steps are through, that is written at once.
import { h, iconElement } from "@/page/h";
import { SHARE_ICON } from "../icon";
import { postLink } from "../link";
import type { Recorder } from "../seen";
import type { Settings } from "../settings";
import {
  fellShort,
  sharedWords,
  stepWords,
  undoneWords,
  undoStepWords,
} from "../words";
import { takeAccent } from "./accent";
import { noteBar } from "./record";
import { share, type Step, TIMES, type Times, undo } from "./steps";
import { say, sayStep } from "./toast";
import {
  barOf,
  buttonOf,
  isPressed,
  lastColumnOf,
  lookOf,
  ownStatus,
  postsIn,
} from "./x";

const BUTTON = "tnx-share-button";

/** What a click on the button will do, for its name and its tip. */
export function labelOf(
  pressed: boolean,
  follows: boolean,
  user: string | null,
): string {
  if (pressed) return "Take back the like and the retweet";
  return follows
    ? `Copy the link, like, retweet and follow ${user ? `@${user}` : "the poster"}`
    : "Copy the link, like and retweet";
}

/** Whether the post is shared, as X says it: liked and reposted. */
const isShared = (article: Element) =>
  isPressed(buttonOf(article, "like")) && isPressed(buttonOf(article, "retweet"));

export type ShareButtons = {
  /** Say again on every button what a click will do: the settings changed. */
  refresh: () => void;
  /** Stop giving buttons to the bars: a test's. */
  stop: () => void;
};

/**
 * Give every post's bar in `root` the share button, now and as X draws more.
 * `kept` is the settings as they are now, which the caller keeps current.
 */
export function installShareButtons({
  kept,
  root = document,
  copy = (text) => navigator.clipboard.writeText(text),
  times = TIMES,
  recorder,
}: {
  kept: Settings;
  root?: Document | HTMLElement;
  /** Put the link on the clipboard: the browser's, or a test's. */
  copy?: (text: string) => Promise<void>;
  times?: Times;
  /** What writes down each post's bar as it is read (#81). */
  recorder?: Recorder;
}): ShareButtons {
  const busy = new WeakSet<Element>();

  const render = (article: Element, button: HTMLButtonElement) => {
    const pressed = isShared(article);
    if (button.getAttribute("aria-pressed") !== String(pressed)) {
      button.setAttribute("aria-pressed", String(pressed));
      button.classList.toggle("tnx-pressed", pressed);
    }
    const words = labelOf(pressed, kept.follow, ownStatus(article)?.user ?? null);
    if (button.getAttribute("aria-label") !== words) {
      button.setAttribute("aria-label", words);
      button.title = words;
    }
  };

  const clicked = async (article: Element, button: HTMLButtonElement) => {
    if (busy.has(button)) return;
    const status = ownStatus(article);
    if (!status) {
      say("The post's link was not found, so nothing was done.", { failed: true });
      return;
    }
    const pressed = button.getAttribute("aria-pressed") === "true";
    // At once, in the click: the clipboard takes it only while the click counts.
    const copied = pressed ? null : copy(postLink(kept.linkHost, status));
    busy.add(button);
    button.setAttribute("aria-busy", "true");
    try {
      if (!copied) {
        const undone = await undo(article, times, (step) =>
          sayStep(undoStepWords(step)),
        );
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
      // The first step says that the link is copied as well.
      let before = "Copied the link. ";
      const begins = (step: Step) => {
        sayStep(`${before}${stepWords(step, status.user)}`);
        before = "";
      };
      const shared = await share(article, { follows: kept.follow, begins }, times);
      say(sharedWords(shared), { failed: fellShort(shared) });
    } finally {
      busy.delete(button);
      button.removeAttribute("aria-busy");
      render(article, button);
      if (recorder) {
        noteBar(recorder, article);
        void recorder.flush();
      }
    }
  };

  /** The post's button, drawn at the end of its bar's last column where it has none yet. */
  const buttonFor = (article: HTMLElement): HTMLButtonElement | null => {
    const bar = barOf(article);
    if (!bar || !buttonOf(article, "like")) return null;
    const drawn = [...bar.querySelectorAll<HTMLButtonElement>(`.${BUTTON}`)].find(
      (button) => button.closest("article") === article,
    );
    if (drawn) return drawn;
    const column = lastColumnOf(bar);
    if (!column) return null;

    const look = lookOf(article);
    const icon = iconElement(SHARE_ICON, "tnx-icon");
    const face = h(
      "div",
      { class: `${look?.face ?? ""} tnx-share-face`.trim() },
      h("div", { class: "tnx-share-ring" }, icon),
    );
    face.setAttribute("dir", "ltr");
    if (look?.colour) face.style.setProperty("--tnx-grey", look.colour);
    const button = h(
      "button",
      {
        type: "button",
        class: `${look?.button ?? ""} ${BUTTON}`.trim(),
        "aria-pressed": "false",
        on: {
          click: (event) => {
            // X opens a post's page on a click in it that no control of X's takes.
            event.stopPropagation();
            void clicked(article, button);
          },
        },
      },
      face,
    );
    if (look?.size) button.style.setProperty("--tnx-size", look.size);
    column.append(h("div", { class: "tnx-share" }, button));
    takeAccent(document);
    return button;
  };

  const scan = () => {
    // X may write `<html>`'s classes again: the tool's rules are under its own.
    document.documentElement.classList.add("tnx-ui");
    for (const article of postsIn(root)) {
      const button = buttonFor(article);
      if (button) render(article, button);
      if (recorder) noteBar(recorder, article);
    }
  };

  const observer = new MutationObserver(scan);
  observer.observe(root instanceof Document ? root.documentElement : root, {
    childList: true,
    subtree: true,
    // X turns a button of the bar by its testid: `like` and `unlike`.
    attributes: true,
    attributeFilter: ["data-testid"],
  });
  scan();
  return { refresh: scan, stop: () => observer.disconnect() };
}
