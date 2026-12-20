// What opens the preview, as the user script has it: the pointer resting on a
// thumbnail for the hover delay, where the settings allow it, and a click on
// a thumbnail in the site's "Gallery" mode, which the script adds to the
// mode box of the sidebar (a signed-in account's). After the preview closes,
// the thumbnail under the pointer does not open it again until the pointer
// has left it.
import type { Settings } from "../../settings";
import { h } from "../h";
import { type Lightbox, postId, visibleArticles } from "./lightbox";
import type { PostStore } from "./post-store";

const LINK = "a.post-preview-link";
const ARTICLE = "article.post-preview[data-id]";

export type Triggers = {
  /** Let go of a hover that is waiting to open the preview. */
  cancel(): void;
  /** Keep the thumbnail under the pointer from opening the preview again at once. */
  suppressUnderPointer(): void;
};

export function initTriggers({
  kept,
  lightbox,
  store,
  keep,
  signal,
}: {
  /** The settings as they are now, which the caller keeps current. */
  kept: Pick<Settings, "hoverPreview" | "hoverDelay" | "galleryMode">;
  lightbox: () => Lightbox;
  store: PostStore;
  /** Keep whether the site is in the gallery mode. */
  keep: (values: Pick<Settings, "galleryMode">) => void;
  /** Takes the listeners away once it is aborted: a test's. */
  signal?: AbortSignal;
}): Triggers {
  let galleryActive = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hoveredLink: Element | null = null;
  let suppressedLink: Element | null = null;
  const pointer = { x: -1, y: -1 };

  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
    hoveredLink = null;
  };

  document.addEventListener(
    "pointermove",
    (event) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    },
    { passive: true, signal },
  );

  document.addEventListener(
    "pointerover",
    (event) => {
      if (
        event.pointerType !== "mouse" ||
        galleryActive ||
        lightbox().isOpen ||
        !kept.hoverPreview
      )
        return;
      const link = (event.target as Element | null)?.closest?.(LINK);
      if (!link || link === hoveredLink || link === suppressedLink) return;
      const article = link.closest<HTMLElement>(ARTICLE);
      if (!article) return;
      cancel();
      hoveredLink = link;
      const articles = visibleArticles();
      void store.ensure(articles.map(postId), Math.max(0, articles.indexOf(article)));
      timer = setTimeout(() => {
        timer = undefined;
        hoveredLink = null;
        lightbox().open(article);
      }, kept.hoverDelay);
    },
    { signal },
  );

  document.addEventListener(
    "pointerout",
    (event) => {
      const leaving = (link: Element | null) =>
        link &&
        !(event.relatedTarget instanceof Node && link.contains(event.relatedTarget));
      if (leaving(suppressedLink)) suppressedLink = null;
      if (leaving(hoveredLink)) cancel();
    },
    { signal },
  );

  document.addEventListener(
    "click",
    (event) => {
      if (
        !galleryActive ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const article = (event.target as Element | null)
        ?.closest?.(LINK)
        ?.closest<HTMLElement>(ARTICLE);
      if (!article) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      lightbox().open(article);
    },
    { capture: true, signal },
  );

  initGalleryMode();

  function initGalleryMode() {
    const select = document.querySelector<HTMLSelectElement>(
      '#mode-box select[name="mode"]',
    );
    if (!select) return;
    if (!select.querySelector('option[value="gallery"]'))
      select.append(h("option", { value: "gallery", text: "Gallery" }));

    // Danbooru keeps the mode itself: it stays on "view" while the gallery
    // mode is on, so that the site's own handling of a click keeps out of it.
    const enterGallery = () => {
      try {
        localStorage.setItem("mode", "view");
      } catch {
        // The site reads its own default.
      }
      document.body.dataset.modeMenu = "view";
      document.getElementById("tag-script-field")?.classList.add("dbx-hidden");
    };

    select.addEventListener(
      "change",
      (event) => {
        galleryActive = select.value === "gallery";
        keep({ galleryMode: galleryActive });
        if (galleryActive) {
          event.stopImmediatePropagation();
          enterGallery();
        } else {
          document.getElementById("tag-script-field")?.classList.remove("dbx-hidden");
        }
      },
      { signal },
    );

    if (kept.galleryMode) {
      galleryActive = true;
      enterGallery();
      const restore = () => {
        select.value = "gallery";
      };
      restore();
      // Danbooru may set its own mode again after the content script ran.
      setTimeout(restore, 0);
      window.addEventListener("load", restore, { once: true, signal });
    }
  }

  return {
    cancel,
    suppressUnderPointer() {
      cancel();
      const el = document.elementFromPoint(pointer.x, pointer.y);
      suppressedLink = el?.closest(LINK) ?? null;
    },
  };
}
