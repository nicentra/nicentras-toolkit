// The preview over pixiv's lists: what opens it, and what it is made of. It
// opens where the pointer rests on a work's thumbnail, on any page of pixiv's
// that lists works, and after it closes the thumbnail under the pointer does
// not open it again until the pointer has left it.
import { onRest } from "@/page/rest";
import { askOptions } from "../../open-options";
import type { Settings } from "../../settings";
import type { Times } from "../steps";
import { createAhead } from "./ahead";
import { createLightbox, type Lightbox } from "./lightbox";
import { firstPicture, thumbnailOf, workOf } from "./list";
import { planResting } from "./plan";
import { createShareButton } from "./share";
import type { TurnTimes } from "./turn";
import { createWorkStore } from "./work-store";

/**
 * How long the pointer rests on a thumbnail before its work is loaded, in
 * ms, so that the preview opens with its picture there: one that only passes
 * over it asks pixiv nothing.
 */
const SETTLED = 150;

export type Preview = {
  lightbox: Lightbox;
  /**
   * The settings changed: an open preview shows its tags by them, and a hover
   * under way is let go of where the hover was turned off.
   */
  refresh: () => void;
};

export function startPreview({
  kept,
  copy,
  follow,
  openSettings = askOptions,
  navigate,
  times,
  turnTimes,
  glance,
  onWork,
  onClosed,
  signal,
}: {
  /** The settings as they are now, which the caller keeps current. */
  kept: Settings;
  /** What a test puts in place of the browser's clipboard, the background script, and pixiv's time. */
  copy?: (text: string) => Promise<void>;
  follow?: Parameters<typeof createShareButton>[0]["follow"];
  openSettings?: () => Promise<void>;
  navigate?: (url: string) => void;
  times?: Times;
  turnTimes?: TurnTimes;
  glance?: number;
  /** Told of each work it shows (`createLightbox`), and as it closed. */
  onWork?: (id: string, from: string | null) => void;
  onClosed?: () => void;
  /** Takes the preview's listeners on the page away once it is aborted: a test's. */
  signal?: AbortSignal;
}): Preview {
  const store = createWorkStore({ times });
  const ahead = createAhead();
  const lightbox = createLightbox({
    store,
    ahead,
    kept,
    share: createShareButton({ kept, store, copy, follow }),
    onClosed: () => {
      resting.suppressUnderPointer();
      onClosed?.();
    },
    onWork,
    copy,
    openSettings,
    navigate,
    turnTimes,
    glance,
    signal,
  });
  let settling: ReturnType<typeof setTimeout> | undefined;
  const resting = onRest({
    target: thumbnailOf,
    allowed: () => kept.hoverPreview && !lightbox.isOpen,
    delay: () => kept.hoverDelay,
    begins: (thumbnail) => {
      settling = setTimeout(() => {
        const id = workOf(thumbnail);
        if (!id || !kept.preloadRange) return;
        ahead.follow(() =>
          planResting(store, { id, guess: firstPicture(thumbnail, id) }),
        );
      }, SETTLED);
    },
    leaves: () => {
      clearTimeout(settling);
      if (!lightbox.isOpen) ahead.stop();
    },
    rested: (thumbnail) => {
      clearTimeout(settling);
      if (kept.hoverPreview && !lightbox.isOpen) lightbox.open(thumbnail);
    },
    signal,
  });
  return {
    lightbox,
    refresh() {
      if (!kept.hoverPreview) resting.cancel();
      lightbox.refresh();
    },
  };
}
