// The preview: a work of pixiv's over the whole page, its images sized to
// the window, with a strip of them where there are several and a bar of what
// is known of it and what can be done with it. Works go sideways, a work's
// images up and down, and past the last image the next work follows, so that
// ↓ alone goes through everything. At the end of a page pixiv goes on to the
// next one behind the preview, which stays open. While it is open, every key
// is its own, and the thumbnail of the work it shows is in the window behind
// it, where the owner comes out again.
//
// pixiv is asked of the work shown and of those around it alone (`plan.ts`),
// and of none that is gone past at speed (`GLANCE`).
import { ChevronLeft, ChevronRight, type IconNode, X } from "lucide";
import { debounce, h } from "@/page/h";
import { onSwipe } from "@/page/swipe";
import { workLink } from "../../link";
import type { Settings } from "../../settings";
import { heartWords } from "../../words";
import type { Press } from "../steps";
import { stepToast } from "../toast";
import type { Ahead } from "./ahead";
import { createBar, icon } from "./bar";
import { keyAction } from "./keys";
import {
  currentPage,
  firstPicture,
  heartOf,
  languageOf,
  pageLink,
  pictureOf,
  placeIn,
  samePage,
  thumbnails,
  workOf,
} from "./list";
import { planAround } from "./plan";
import type { ShareButton } from "./share";
import { createStage, SET, type Size, sizeOf } from "./stage";
import { createStrip } from "./strip";
import { turnPage, type TurnTimes } from "./turn";
import { turn as turnWheel, type Wheel, wheelAt } from "./wheel";
import type { Artwork, Picture } from "./work";
import type { WorkStore } from "./work-store";

/** The settings the preview reads, as they are now. */
export type PreviewSettings = Pick<
  Settings,
  "crossPage" | "preloadRange" | "imageQuality" | "tagTranslations" | "linkHost"
>;

export type Lightbox = {
  readonly isOpen: boolean;
  /** Open the preview at a thumbnail of the page. */
  open(thumbnail: HTMLAnchorElement): void;
  close(): void;
  /** The settings changed: show what goes by them. */
  refresh(): void;
};

/**
 * How long a work is shown before the next one counts as gone to at leisure,
 * in ms: one gone past sooner asks pixiv nothing, and loads nothing.
 */
export const GLANCE = 300;

/**
 * How quickly after one image the next one counts as flicked past, in ms, as
 * with a key held down: it shows its thumbnail alone until the key rests.
 */
const FLICK = 120;

/**
 * How near the strip's arrow that was clicked last a click on the stage may
 * be and still be meant for it, in px: past the last image the next work may
 * have no strip, and the arrow is gone from under the pointer.
 */
const ARROW = 24;

/** How near the window's edge a thumbnail may be and still be in sight, in px: pixiv's head lies over it. */
const EDGE = 72;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Name an icon-only button, for the pointer and for a screen reader alike. */
function name(button: HTMLElement, label: string) {
  button.title = label;
  button.setAttribute("aria-label", label);
}

export function createLightbox({
  store,
  ahead,
  kept,
  share,
  onClosed,
  onWork,
  copy = (text) => navigator.clipboard.writeText(text),
  openSettings,
  navigate = (url) => location.assign(url),
  turnTimes,
  glance = GLANCE,
  signal,
}: {
  store: WorkStore;
  /** What is loaded before it is gone to. */
  ahead: Ahead;
  /** The settings as they are now, which the caller keeps current. */
  kept: PreviewSettings;
  share: ShareButton;
  /** Told when the preview closed, with the pointer where it is. */
  onClosed: () => void;
  /** Told of each work it shows: of the one before it too, where it was gone on from that one. */
  onWork?: (id: string, from: string | null) => void;
  copy?: (text: string) => Promise<void>;
  /** Have the background script open the preview's settings. */
  openSettings: () => Promise<void>;
  /** Go to another page of the site. */
  navigate?: (url: string) => void;
  turnTimes?: TurnTimes;
  glance?: number;
  /** Takes the listeners on the page away once it is aborted: a test's. */
  signal?: AbortSignal;
}): Lightbox {
  let built: ReturnType<typeof build> | null = null;
  let isOpen = false;
  let list: HTMLAnchorElement[] = [];
  /** The work shown: its thumbnail, its id, its place in the list, and the image of it shown. */
  let shown = { link: null as unknown as HTMLAnchorElement, id: "", index: 0 };
  let at = 0;
  /** The way the owner is going through the list. */
  let going: 1 | -1 = 1;
  /** Counts what is shown: an answer that comes late is for what was shown before. */
  let turn = 0;
  /** When the work shown was gone to, and its image, by `Date.now()`: 0 as the preview opens. */
  let since = 0;
  let flicked = 0;
  /** Where the strip's arrow was clicked last. */
  let arrowAt: { x: number; y: number } | null = null;
  /** The turn of pixiv's page under way, and the address the list shown is of. */
  let turning: AbortController | null = null;
  let address = { pathname: "", search: "" };
  let wheel: Wheel = wheelAt(0, Number.NEGATIVE_INFINITY);
  let wheeled = Number.NEGATIVE_INFINITY;
  /** Whether what is shown is looked at, not gone past at speed: then what is around it is loaded. */
  let settled = true;
  let settling: ReturnType<typeof setTimeout> | undefined;

  // The owner may be scrolling the page as the preview opens: the wheel that
  // turns then is not for it.
  document.addEventListener(
    "wheel",
    (event) => {
      if (!isOpen) wheeled = event.timeStamp;
    },
    { passive: true, signal },
  );

  function build() {
    const button = (className: string, label: string, node: IconNode, on: () => void) =>
      h(
        "button",
        {
          type: "button",
          class: className,
          title: label,
          "aria-label": label,
          on: { click: on },
        },
        icon(node),
      );
    const root = h("div", {
      class: "pnx-lb",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": "Artwork preview",
      tabindex: "-1",
    });
    const stage = createStage({
      quality: () => kept.imageQuality,
      zip: (address, gone) => ahead.zip(address, gone),
      onAnimation: () => {
        if (isOpen) render();
      },
    });
    const strip = createStrip({
      pick: (image) => {
        if (turning || image === at) return;
        at = image;
        void showImage();
      },
      step: (by, { clientX, clientY }) => {
        arrowAt = { x: clientX, y: clientY };
        goImage(by);
      },
    });
    const previous = button(
      "pnx-lb-nav pnx-lb-prev",
      "Previous work (←)",
      ChevronLeft,
      () => goWork(-1, "first"),
    );
    const next = button("pnx-lb-nav pnx-lb-next", "Next work (→)", ChevronRight, () =>
      goWork(1, "first"),
    );
    const bar = createBar({
      signedIn: store.signedIn,
      share: share.button,
      overlay: root,
      onBookmark: () => void toggleBookmark(),
      onPlay: () => stage.animation?.toggle(),
      copyLink: async () => {
        try {
          await copy(workLink(kept.linkHost, shown.id, at + 1));
          return true;
        } catch {
          stepToast().end("The link could not be copied.", { failed: true });
          return false;
        }
      },
      onSettings: () => {
        openSettings().catch(() =>
          stepToast().end("The extension's options could not be opened.", {
            failed: true,
          }),
        );
      },
    });
    stage.element.append(
      strip.element,
      previous,
      next,
      button("pnx-lb-close", "Close (Esc)", X, () => close()),
    );
    root.append(stage.element, bar.element, bar.panel);

    stage.element.addEventListener("click", (event) => {
      if (event.target !== stage.element) return;
      const { clientX, clientY } = event;
      const meant =
        arrowAt && Math.hypot(clientX - arrowAt.x, clientY - arrowAt.y) < ARROW;
      if (!meant) close();
    });
    onSwipe(stage.element, (step) => goWork(step, "first"));
    root.addEventListener("wheel", onWheel, { passive: false });
    store.onChange = () => {
      if (isOpen) render();
    };
    document.body.append(root);
    return { root, stage, strip, bar, previous, next };
  }

  const parts = () => (built ??= build());

  // ---- Opening and closing --------------------------------------------------

  const onResize = debounce(() => {
    if (!isOpen || !built) return;
    built.stage.layout();
    built.bar.tags.position();
  }, 50);

  const here = () => ({
    pathname: document.location.pathname,
    search: document.location.search,
  });

  /** pixiv went to another page by itself: the browser's Back, as a rule. */
  const onPopState = () => {
    const now = here();
    if (turning || now.pathname !== address.pathname || now.search !== address.search)
      close();
  };

  /** The page changed behind the preview: pixiv added to the list, or went elsewhere. */
  const onPage = debounce(() => {
    if (!isOpen || turning) return;
    if (samePage(here(), address)) {
      readList();
      render();
      loadAheadAgain();
    } else close();
  }, 150);
  const watcher = new MutationObserver((changes) => {
    // What the preview draws of its own is none of the page's.
    if (changes.some(({ target }) => !built?.root.contains(target))) onPage();
  });

  function open(thumbnail: HTMLAnchorElement) {
    const id = workOf(thumbnail);
    if (!id) return;
    const { root } = parts();
    list = thumbnails();
    shown = { link: thumbnail, id, index: 0 };
    shown.index = Math.max(0, placeIn(list, shown));
    if (!list.length) list = [thumbnail];
    if (!isOpen) {
      isOpen = true;
      root.classList.add("pnx-open");
      window.addEventListener("keydown", onKeyDown, { capture: true, signal });
      window.addEventListener("resize", onResize, { signal });
      window.addEventListener("popstate", onPopState, { signal });
      watcher.observe(document.body, { childList: true, subtree: true });
      root.focus({ preventScroll: true });
      wheel = wheelAt(performance.now(), wheeled);
    }
    address = here();
    going = 1;
    since = 0;
    flicked = 0;
    arrowAt = null;
    void showWork("first");
    onWork?.(id, null);
  }

  function close() {
    if (!isOpen || !built) return;
    isOpen = false;
    turn++;
    turning?.abort();
    turning = null;
    clearTimeout(settling);
    ahead.stop();
    built.bar.tags.hide();
    built.stage.clear();
    built.strip.hide();
    built.root.classList.remove("pnx-open");
    watcher.disconnect();
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("popstate", onPopState);
    onClosed();
  }
  signal?.addEventListener("abort", close);

  // ---- From work to work, from image to image, from page to page ------------

  /** Read the list from the page anew: pixiv adds to it, and draws it again. */
  function readList() {
    const now = thumbnails();
    const index = placeIn(now, shown);
    if (index === -1) return;
    list = now;
    shown.index = index;
    const link = now[index] as HTMLAnchorElement;
    if (workOf(link) === shown.id) shown.link = link;
  }

  const canTurn = (step: 1 | -1) => kept.crossPage && !!pageLink(step);

  function goWork(step: 1 | -1, image: "first" | "last") {
    if (turning) return;
    going = step;
    readList();
    // Where the work is gone from the list, another one stands in its place.
    const gone =
      !!list[shown.index] && workOf(list[shown.index] as Element) !== shown.id;
    const index = shown.index + (gone && step === 1 ? 0 : step);
    const link = list[index];
    if (link) {
      const from = step === 1 ? shown.id : null;
      shown = { link, id: workOf(link) ?? "", index };
      void showWork(image);
      onWork?.(shown.id, from);
    } else if (canTurn(step)) void goPage(step, image);
  }

  function goImage(step: 1 | -1) {
    if (turning) return;
    const work = store.get(shown.id);
    // How many images it has is not known yet: the next work is not its next image.
    if (!work && !parts().stage.failed) return;
    const next = at + step;
    if (next >= 0 && next < (work?.count ?? 1)) {
      at = next;
      void showImage();
    } else goWork(step, step === 1 ? "first" : "last");
  }

  async function goPage(step: 1 | -1, image: "first" | "last") {
    const { stage } = parts();
    const under = new AbortController();
    turning = under;
    const which = step === 1 ? "next" : "previous";
    stage.say(`Loading the ${which} page…`);
    const link = await turnPage(step, { signal: under.signal, times: turnTimes });
    if (under.signal.aborted) return;
    turning = null;
    address = here();
    if (!link) {
      stage.say(`pixiv did not show the ${which} page in time.`);
      readList();
      render();
      return;
    }
    list = thumbnails();
    const from = step === 1 ? shown.id : null;
    shown = { link, id: workOf(link) ?? "", index: Math.max(0, list.indexOf(link)) };
    void showWork(image);
    onWork?.(shown.id, from);
  }

  // ---- What is shown --------------------------------------------------------

  /** The size of a thumbnail, until pixiv says the image's own. */
  const sizeIn = (link: HTMLElement): Size => {
    const image = link.querySelector("img");
    return {
      width: image?.naturalWidth || 1,
      height: image?.naturalHeight || 1,
      known: false,
    };
  };

  /** Show the work gone to, at its first image, or at its last. */
  async function showWork(image: "first" | "last") {
    const { stage } = parts();
    const now = ++turn;
    const { id, link } = shown;
    // As the preview opens, the pointer is on the thumbnail: it stays there.
    if (since) bringIntoWindow(link);
    let atSpeed = Date.now() - since < glance;
    since = Date.now();
    clearTimeout(settling);
    settled = !atSpeed;
    at = 0;
    const heart = heartOf(link, id);
    if (heart) store.sawHeart(id, heart.full);

    let work = store.get(id);
    if (!work) {
      stage.wait(pictureOf(link), sizeIn(link));
      render();
      if (atSpeed) await pause(glance);
      if (now !== turn) return;
      atSpeed = false;
      const asked = store.load(id);
      // Beside it, not after it: pixiv answers several at once as soon as one.
      loadAhead();
      work = (await asked) ?? undefined;
      if (now !== turn) return;
      if (!work) {
        stage.fail("Couldn’t load this artwork.");
        return;
      }
    }
    at = image === "last" ? work.count - 1 : 0;
    void showImage(atSpeed);
  }

  /** Show the image `at` of the work shown; of one gone past at speed, pixiv is not asked. */
  async function showImage(atSpeed = false) {
    const { stage } = parts();
    const now = ++turn;
    const { id, link } = shown;
    const work = store.get(id);
    if (!work) return;

    // The room for the strip is there before the image is fitted beside it.
    stage.element.classList.toggle(SET, work.count > 1);
    const known = store.pictures(id);
    const picture = known?.[at] ?? (at === 0 ? work.first : undefined);
    let quick = atSpeed;
    if (picture) quick = showPicture(work, picture, now) || atSpeed;
    else stage.wait(pictureOf(link), sizeIn(link));
    render();
    loadAhead(quick);
    if (known) return;

    if (atSpeed) await pause(glance);
    if (now !== turn) return;
    const pictures = await store.loadPictures(id);
    if (now !== turn) return;
    if (!picture) {
      const found = pictures?.[at];
      if (found) showPicture(work, found, now);
      else stage.fail("Couldn’t load this artwork’s images.");
    }
    render();
    loadAheadAgain();
  }

  /**
   * Put an image on the stage: at once, or once the key that flicks through
   * them rests. Gives back whether it was flicked to.
   */
  function showPicture(work: Artwork, picture: Picture, now: number): boolean {
    const { stage } = parts();
    const thumbnail =
      (at === 0 ? pictureOf(shown.link) || work.first.thumb : picture.thumb) ?? "";
    const show = () =>
      stage.show(
        {
          picture,
          ugoira: work.ugoira ? () => store.loadUgoira(work.id) : undefined,
        },
        thumbnail,
      );
    const quick = Date.now() - flicked < FLICK;
    flicked = Date.now();
    if (!quick || ahead.has(picture.regular ?? "")) {
      show();
      return quick;
    }
    stage.wait(thumbnail, sizeOf(picture));
    setTimeout(() => {
      if (now === turn) show();
    }, FLICK);
    return quick;
  }

  /** The thumbnail of the work shown, in the window behind the preview. */
  function bringIntoWindow(link: HTMLElement) {
    const { top, bottom } = link.getBoundingClientRect();
    if (top < EDGE || bottom > window.innerHeight)
      link.scrollIntoView({ block: "center" });
  }

  /**
   * Load what is likely next from where the owner is now: at once, or, gone
   * past at speed, once it has been shown a moment.
   */
  function loadAhead(atSpeed = false) {
    clearTimeout(settling);
    settled = !atSpeed;
    const { stage } = parts();
    const on = list;
    const from = { index: shown.index, at, step: going };
    const near = (place: number) => {
      const link = on[place];
      const id = link && workOf(link);
      return id ? { id, guess: firstPicture(link, id) } : null;
    };
    const begin = () => {
      settled = true;
      ahead.follow(() =>
        planAround(store, {
          ...from,
          near,
          range: kept.preloadRange,
          zipOf: (work, ugoira) => stage.zipOf(work, ugoira),
        }),
      );
    };
    if (atSpeed) settling = setTimeout(begin, glance);
    else begin();
  }

  /** Load ahead anew, as more is known now or the list grew; of one gone past at speed, in its time. */
  const loadAheadAgain = () => {
    if (settled) loadAhead();
  };

  function render() {
    const { stage, strip, bar, previous, next } = parts();
    const { id, link, index } = shown;
    const work = store.get(id);
    const pictures = store.pictures(id);
    const count = work?.count ?? 1;
    stage.element.classList.toggle(SET, count > 1);

    // What is beyond the work shown, each way: another work, another page, or nothing.
    const beyond = (step: 1 | -1) => {
      if (step === 1 ? index < list.length - 1 : index > 0) return "work";
      return canTurn(step) ? "page" : null;
    };
    const [before, after] = [beyond(-1), beyond(1)];
    previous.hidden = !before;
    next.hidden = !after;
    name(previous, `Previous ${before ?? "work"} (←)`);
    name(next, `Next ${after ?? "work"} (→)`);
    const up = at > 0 ? "image" : before;
    const down = at < count - 1 ? "image" : after;
    strip.render({
      id,
      count,
      pictures,
      at,
      up: up && `Previous ${up} (↑)`,
      down: down && `Next ${down} (↓)`,
    });
    bar.render({
      place: index + 1,
      places: list.length,
      page: currentPage(),
      href: link.href,
      language: languageOf(link),
      work,
      picture: pictures?.[at] ?? (at === 0 ? work?.first : undefined),
      at,
      bookmark: store.bookmark(id),
      playing: stage.animation ? stage.animation.playing : null,
      translations: kept.tagTranslations,
    });
    share.render(id, at + 1, pressHeart(link, id));
  }

  // ---- What can be done -----------------------------------------------------

  /** A click on pixiv's own heart of the work, where there is one that says what pixiv says. */
  const pressHeart =
    (link: Element, id: string): Press =>
    (bookmarked) => {
      const heart = link.isConnected ? heartOf(link, id) : null;
      if (!heart || heart.button.disabled || heart.full !== bookmarked) return null;
      heart.button.click();
      return heart.button;
    };

  async function toggleBookmark() {
    const { id, link } = shown;
    const now = store.bookmark(id);
    if (!store.signedIn || !now) return;
    const want = !now.bookmarked;
    const end = await store.setBookmark(id, want, pressHeart(link, id));
    const words = heartWords(end, want);
    if (words) stepToast().end(words, { failed: true });
  }

  function onWheel(event: WheelEvent) {
    // Firefox says a wheel's size in lines only where the unit is read first.
    const lines = event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL;
    const { deltaX, deltaY, timeStamp } = event;
    // A zoom is the browser's, and what scrolls by itself does.
    if (event.ctrlKey || scrolls(event.target)) return;
    event.preventDefault();
    if (Math.abs(deltaX) > Math.abs(deltaY)) return;
    const [next, step] = turnWheel(wheel, { at: timeStamp, by: deltaY, lines });
    wheel = next;
    if (step) goImage(step);
  }

  /** Whether the wheel over `target` scrolls a part of the preview: the strip, or the tags. */
  function scrolls(target: EventTarget | null): boolean {
    const part =
      target instanceof Element ? target.closest(".pnx-lb-strip, .pnx-lb-tags") : null;
    return !!part && part.scrollHeight > part.clientHeight;
  }

  function onKeyDown(event: KeyboardEvent) {
    if (!isOpen) return;
    const onControl =
      event.target instanceof Element &&
      !!event.target.closest(".pnx-lb button, .pnx-lb a");
    const what = keyAction(event, onControl);
    if (what === "pass") return;
    // Every other key too, so that pixiv's own shortcuts do nothing behind it.
    event.stopImmediatePropagation();
    if (!what.action) return;
    event.preventDefault();
    const { stage, bar } = parts();
    switch (what.action) {
      case "previousWork":
        goWork(-1, "first");
        break;
      case "nextWork":
        goWork(1, "first");
        break;
      case "previousImage":
        goImage(-1);
        break;
      case "nextImage":
        goImage(1);
        break;
      case "escape":
        if (bar.tags.isOpen) bar.tags.hide();
        else close();
        break;
      case "tags":
        bar.tags.toggle();
        break;
      case "open":
        navigate(bar.href);
        break;
      case "playPause":
        stage.animation?.toggle();
        break;
      case "bookmark":
        // Held down, it would turn and turn.
        if (!event.repeat) void toggleBookmark();
        break;
      case "share":
        // Held down, it would share, and then take the share back.
        if (!event.repeat) share.button.click();
        break;
    }
  }

  return {
    get isOpen() {
      return isOpen;
    },
    open,
    close,
    refresh() {
      if (isOpen) render();
    },
  };
}
