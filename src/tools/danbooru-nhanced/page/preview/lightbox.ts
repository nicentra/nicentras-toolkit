// The preview, as the user script draws it: a post over the whole page, its
// picture or its video sized to the window, and under it a bar of what is
// known of it (its place in the list and the page, its artists, its rating,
// its size), its score and the account's vote and favourite, the sound, its
// tags, the post's page, and its source with a button that copies it. It
// goes from post to post with the arrows, the buttons and a swipe, on to
// the next page or the previous one at the end of a page, and loads the
// posts around the one shown ahead. While it is open, every key is its own.
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Heart,
  Link,
  Tag,
  Volume2,
  VolumeX,
  X,
} from "lucide";
import { RATINGS, type User } from "../../query";
import type { Settings } from "../../settings";
import { debounce, h, icon } from "../h";
import { toast } from "../overlays";
import { keyAction } from "./keys";
import { handOff, type Pagination, pageLink, currentPage } from "./pages";
import {
  imageUrl,
  mediaKind,
  type Post,
  preloadPlan,
  sourceUrl,
  TAG_CATEGORIES,
  tagsOf,
} from "./post";
import type { PostStore } from "./post-store";
import type { ShareButton } from "./share-button";

/** The thumbnails of the page's list, in its order: those shown (not blacklisted). */
export const visibleArticles = (): HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>("article.post-preview[data-id]")].filter(
    (article) => article.getClientRects().length > 0,
  );

/** The post a thumbnail is of. */
export const postId = (article: HTMLElement) => Number(article.dataset.id);

const RATING_LABELS: Record<string, string> = Object.fromEntries(
  RATINGS.map((rating) => [rating.key, rating.label]),
);

/** The settings the preview reads, as they are now. */
export type PreviewSettings = Pick<
  Settings,
  "crossPage" | "imageQuality" | "loopVideos" | "volume" | "sound" | "preloadRange"
>;

export type Lightbox = {
  readonly isOpen: boolean;
  /** Open the preview at a thumbnail of the page's list, or show it where it is open. */
  open(article: HTMLElement): void;
  close(): void;
};

/** Name an icon-only button, for the pointer and for a screen reader alike. */
function name(button: HTMLElement, label: string) {
  button.title = label;
  button.setAttribute("aria-label", label);
}

/** Stop a video, and let go of its file. */
function destroyVideo(video: HTMLVideoElement) {
  video.pause();
  video.removeAttribute("src");
  video.load();
}

export function createLightbox({
  user,
  store,
  pagination,
  kept,
  keep,
  onClosed,
  navigate = (url) => location.assign(url),
  share,
  signal,
}: {
  user: User;
  store: PostStore;
  pagination: Pagination;
  /** The settings as they are now, which the caller keeps current. */
  kept: PreviewSettings;
  /** Keep a change of the settings the preview makes: a video's sound and volume. */
  keep: (values: Partial<Pick<Settings, "sound" | "volume">>) => void;
  /** Told when the preview closed, with the pointer where it is. */
  onClosed: () => void;
  /** Go to another page of the site. */
  navigate?: (url: string) => void;
  /** The share button, after "Copy source link" (#76), with the badge of the source's site before it (#81). */
  share?: ShareButton;
  /** Takes the listeners on the window away once it is aborted: a test's. */
  signal?: AbortSignal;
}): Lightbox {
  let built: ReturnType<typeof build> | null = null;
  let isOpen = false;
  let list: HTMLElement[] = [];
  let index = 0;
  let token = 0;
  let media: HTMLImageElement | HTMLVideoElement | null = null;
  let turning = false;
  let tagsPinned = false;
  let tagsTimer: ReturnType<typeof setTimeout> | undefined;
  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  let source: string | null = null;
  const preloadedImages = new Map<number, HTMLImageElement>();
  const preloadedVideos = new Map<number, HTMLVideoElement>();

  const article = () => list[index] as HTMLElement;
  const post = (): Post | undefined => store.posts.get(postId(article()));
  const isVideo = (el: typeof media): el is HTMLVideoElement => el?.tagName === "VIDEO";

  function build() {
    const button = (
      className: string,
      label: string,
      node: Parameters<typeof icon>[0],
      onClick: () => void,
    ) =>
      h(
        "button",
        {
          type: "button",
          class: className,
          title: label,
          "aria-label": label,
          on: { click: onClick },
        },
        icon(node),
      );

    const placeholder = h("img", { class: "dbx-lb-placeholder", alt: "" });
    const message = h("div", { class: "dbx-lb-message", role: "status" });
    const frame = h("div", { class: "dbx-lb-frame" }, [
      placeholder,
      h("div", { class: "dbx-lb-spinner" }),
      message,
    ]);
    const prevButton = button(
      "dbx-lb-nav dbx-lb-prev",
      "Previous (←)",
      ChevronLeft,
      () => go(-1),
    );
    const nextButton = button("dbx-lb-nav dbx-lb-next", "Next (→)", ChevronRight, () =>
      go(1),
    );
    const stage = h("div", { class: "dbx-lb-stage" }, [
      frame,
      prevButton,
      nextButton,
      button("dbx-lb-close", "Close (Esc)", X, () => close()),
    ]);

    const counter = h("span", { class: "dbx-lb-counter" });
    const pageInfo = h("span", { class: "dbx-lb-page" });
    const artists = h("span", { class: "dbx-lb-artists" });
    const rating = h("span", { class: "dbx-lb-rating" });
    const meta = h("span", { class: "dbx-lb-meta" });
    const upButton = button("dbx-lb-btn dbx-lb-up", "Upvote (W)", ArrowUp, () =>
      act((id) => store.vote(id, 1)),
    );
    const score = h("span", { class: "dbx-lb-score", title: "Score" });
    const downButton = button("dbx-lb-btn dbx-lb-down", "Downvote (S)", ArrowDown, () =>
      act((id) => store.vote(id, -1)),
    );
    const favCount = h("span");
    const favButton = h(
      "button",
      {
        type: "button",
        class: "dbx-lb-btn dbx-lb-fav",
        title: "Favorite (F)",
        "aria-label": "Favorite",
        on: { click: () => act((id) => store.toggleFavorite(id)) },
      },
      [icon(Heart), favCount],
    );
    const soundButton = h("button", {
      type: "button",
      class: "dbx-lb-btn",
      title: "Sound (M)",
      "aria-label": "Toggle sound",
      on: { click: () => toggleSound() },
    });
    const tagsCount = h("span", { class: "dbx-lb-tags-count" });
    const tagsButton = h(
      "button",
      {
        type: "button",
        class: "dbx-lb-btn dbx-lb-tags-btn",
        title: "Tags (T)",
        "aria-expanded": "false",
        on: { click: () => toggleTags() },
      },
      [icon(Tag), "Tags", tagsCount],
    );
    const tagsPanel = h("div", { class: "dbx-lb-tags", role: "tooltip", hidden: true });
    for (const el of [tagsButton, tagsPanel] as HTMLElement[]) {
      el.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "mouse") showTags();
      });
      el.addEventListener("pointerleave", (event) => {
        if (event.pointerType === "mouse" && !tagsPinned) hideTagsSoon();
      });
    }
    const openLink = h(
      "a",
      {
        class: "dbx-lb-btn dbx-lb-open-link",
        title: "Open post (Enter)",
        target: "_blank",
      },
      [icon(ExternalLink), "Open post"],
    );
    const sourceHost = h("span", { class: "dbx-lb-source-host" });
    const sourceLink = h(
      "a",
      {
        class: "dbx-lb-btn dbx-lb-source",
        target: "_blank",
        rel: "noopener noreferrer",
      },
      [icon(Link), sourceHost],
    );
    const copyButton = h(
      "button",
      {
        type: "button",
        class: "dbx-lb-btn dbx-lb-copy",
        title: "Copy source link",
        "aria-label": "Copy source link",
        on: { click: () => void copySource() },
      },
      icon(Copy),
    );

    const bar = h("div", { class: "dbx-lb-bar" }, [
      h("div", { class: "dbx-lb-group" }, [counter, pageInfo, artists, rating, meta]),
      h("div", { class: "dbx-lb-spacer" }),
      h("div", { class: "dbx-lb-group" }, [
        user.signedIn
          ? h("div", { class: "dbx-lb-group" }, [upButton, score, downButton])
          : score,
        user.signedIn ? favButton : null,
        soundButton,
        tagsButton,
        openLink,
        h("div", { class: "dbx-lb-group dbx-lb-source-group" }, [
          sourceLink,
          copyButton,
          share?.badge ?? null,
          share?.button ?? null,
        ]),
      ]),
    ]);

    const root = h(
      "div",
      {
        class: "dbx-lb",
        role: "dialog",
        "aria-modal": "true",
        "aria-label": "Post preview",
        tabindex: "-1",
      },
      [stage, bar, tagsPanel],
    );

    stage.addEventListener("click", (event) => {
      if (event.target === stage) close();
    });
    root.addEventListener("pointerdown", (event) => {
      const target = event.target as Node;
      if (tagsPinned && !tagsPanel.contains(target) && !tagsButton.contains(target))
        hideTags();
    });
    let touchStart: { x: number; y: number } | null = null;
    stage.addEventListener(
      "touchstart",
      (event) => {
        const touch = event.changedTouches[0];
        if (touch) touchStart = { x: touch.clientX, y: touch.clientY };
      },
      { passive: true },
    );
    stage.addEventListener(
      "touchend",
      (event) => {
        const touch = event.changedTouches[0];
        const start = touchStart;
        touchStart = null;
        if (!touch || !start) return;
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
      },
      { passive: true },
    );

    store.onChange = () => {
      if (isOpen) render();
    };
    // Back on this page from the browser's back-forward cache after a page turn.
    window.addEventListener(
      "pageshow",
      (event) => {
        if (!event.persisted || !turning) return;
        turning = false;
        message.textContent = "";
      },
      { signal },
    );
    document.body.append(root);

    return {
      root,
      stage,
      frame,
      placeholder,
      message,
      prevButton,
      nextButton,
      counter,
      pageInfo,
      artists,
      rating,
      meta,
      upButton,
      score,
      downButton,
      favButton,
      favCount,
      soundButton,
      tagsButton,
      tagsCount,
      tagsPanel,
      openLink,
      sourceLink,
      sourceHost,
      copyButton,
    };
  }

  const parts = () => built ?? (built = build());

  const onResize = debounce(() => {
    layout();
    positionTags();
  }, 50);

  function open(at: HTMLElement) {
    const { root } = parts();
    list = visibleArticles();
    index = list.indexOf(at);
    if (index === -1) {
      list = [at];
      index = 0;
    }
    void store.ensure(list.map(postId), index);
    void pagination.loadTotal().then(() => {
      if (isOpen) render();
    });

    if (!isOpen) {
      isOpen = true;
      root.classList.add("dbx-open");
      document.documentElement.classList.add("dbx-lb-open");
      window.addEventListener("keydown", onKeyDown, { capture: true, signal });
      window.addEventListener("resize", onResize, { signal });
      root.focus({ preventScroll: true });
    }
    void show();
  }

  function close() {
    if (!isOpen || !built) return;
    isOpen = false;
    turning = false;
    token++;
    hideTags();
    clearMedia();
    clearPreloads();
    built.root.classList.remove("dbx-open");
    document.documentElement.classList.remove("dbx-lb-open");
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("resize", onResize);
    onClosed();
  }

  function go(step: number) {
    if (turning) return;
    const next = index + step;
    if (next >= 0 && next < list.length) {
      index = next;
      void show();
    } else if (canTurnPage(step)) {
      turnPage(step);
    }
  }

  const canTurnPage = (step: number) => kept.crossPage && !!pageLink(step);

  // The next or the previous page is loaded, and opens the preview again
  // (`takeHandOff`).
  function turnPage(step: number) {
    const url = pageLink(step);
    if (!url) return;
    turning = true;
    handOff(url, step > 0 ? "first" : "last");
    parts().message.textContent =
      step > 0 ? "Loading the next page…" : "Loading the previous page…";
    navigate(url);
  }

  async function show() {
    const { frame, placeholder, message } = parts();
    const shown = ++token;
    const at = article();
    const id = postId(at);

    clearMedia();
    frame.classList.remove("dbx-ready", "dbx-failed");
    message.textContent = "";
    const thumbnail = at.querySelector<HTMLImageElement>("img.post-preview-image, img");
    placeholder.src = thumbnail?.currentSrc || thumbnail?.src || "";
    render();
    layout();

    await store.ensure([id]);
    if (shown !== token) return;

    const known = post();
    render();
    layout();
    if (!known) {
      fail("Couldn’t load this post.");
      return;
    }
    mount(known);
    preloadAround();
  }

  // The frame takes the post's proportions, so that the placeholder and the
  // picture over it line up.
  function layout() {
    if (!isOpen) return;
    const { frame } = parts();
    const known = post();
    const thumbnail = article().querySelector("img.post-preview-image, img");
    const width = known?.image_width || Number(thumbnail?.getAttribute("width")) || 1;
    const height =
      known?.image_height || Number(thumbnail?.getAttribute("height")) || 1;
    const fitted = fit(width, height, !!known);
    frame.style.width = `${fitted.width}px`;
    frame.style.height = `${fitted.height}px`;
  }

  function fit(width: number, height: number, capAtNatural = true) {
    const { stage } = parts();
    const style = getComputedStyle(stage);
    const px = (value: string) => Number.parseFloat(value) || 0;
    const availableWidth =
      stage.clientWidth - px(style.paddingLeft) - px(style.paddingRight);
    const availableHeight =
      stage.clientHeight - px(style.paddingTop) - px(style.paddingBottom);
    let scale = Math.min(availableWidth / width, availableHeight / height);
    if (capAtNatural) scale = Math.min(scale, 1);
    return {
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
    };
  }

  function mount(shown: Post) {
    const { frame } = parts();
    const kind = mediaKind(shown);
    if (kind === "missing") {
      fail("The file isn’t available. Open the post to view it.");
      return;
    }
    if (kind === "unsupported") {
      fail(`.${shown.file_ext} files can’t be previewed. Open the post to view it.`);
      return;
    }

    const element: HTMLImageElement | HTMLVideoElement =
      kind === "video"
        ? (preloadedVideos.get(shown.id) ?? h("video"))
        : h("img", { alt: "" });
    if (kind === "video" && !preloadedVideos.has(shown.id))
      (element as HTMLVideoElement).src = shown.large_file_url ?? shown.file_url ?? "";
    preloadedVideos.delete(shown.id);
    media = element;
    element.dataset.postId = String(shown.id);
    element.classList.add("dbx-lb-media");
    element.addEventListener("error", () => {
      if (element === media) fail("The file failed to load.");
    });

    if (isVideo(element)) {
      const video = element;
      video.loop = kept.loopVideos;
      video.controls = true;
      video.playsInline = true;
      video.volume = kept.volume;
      video.muted = !kept.sound;
      video.addEventListener("volumechange", () => {
        // Muted only because the browser refused to play it with sound: the
        // setting stays as it is.
        if (video.dataset.autoMuted && video.muted) {
          renderSound();
          return;
        }
        delete video.dataset.autoMuted;
        keep({ volume: video.volume, sound: !video.muted });
        renderSound();
      });
      video.addEventListener("loadeddata", () => ready(video));
      frame.append(video);
      if (video.readyState >= 2) ready(video);
      video.play().catch(() => {
        if (video !== media || video.muted) return;
        video.dataset.autoMuted = "1";
        video.muted = true;
        video.play().catch(() => undefined);
      });
    } else {
      const image = element;
      image.decoding = "async";
      image.addEventListener("load", () => ready(image));
      image.src = imageUrl(shown, frame.offsetWidth, kept.imageQuality) ?? "";
      frame.append(image);
    }
    renderSound();
  }

  function ready(element: HTMLElement) {
    if (element !== media) return;
    element.classList.add("dbx-loaded");
    parts().frame.classList.add("dbx-ready");
  }

  function fail(words: string) {
    const { frame, message } = parts();
    frame.classList.add("dbx-failed");
    message.textContent = words;
  }

  function clearMedia() {
    const was = media;
    media = null;
    if (!was) return;
    if (isVideo(was)) destroyVideo(was);
    was.remove();
  }

  function render() {
    const p = parts();
    const at = article();
    const shown = post();
    const id = postId(at);

    p.counter.textContent = `${index + 1} / ${list.length}`;
    const page = currentPage();
    const total = pagination.total;
    p.pageInfo.hidden = !page;
    p.pageInfo.textContent = page
      ? `Page ${page.toLocaleString()}${total ? ` of ${total.toLocaleString()}` : ""}`
      : "";

    const atStart = index === 0;
    const atEnd = index === list.length - 1;
    p.prevButton.hidden = atStart && !canTurnPage(-1);
    p.nextButton.hidden = atEnd && !canTurnPage(1);
    name(p.prevButton, atStart ? "Previous page (←)" : "Previous (←)");
    name(p.nextButton, atEnd ? "Next page (→)" : "Next (→)");

    p.artists.replaceChildren(
      ...(shown ? tagsOf(shown, "artist") : []).map((tag) =>
        h("a", {
          href: `/posts?tags=${encodeURIComponent(tag)}`,
          text: tag.replace(/_/g, " "),
        }),
      ),
    );

    const rating = shown?.rating || at.dataset.rating;
    p.rating.dataset.rating = rating ?? "";
    p.rating.textContent = (rating && RATING_LABELS[rating]) || "";
    p.rating.hidden = !rating;
    p.meta.textContent = shown
      ? `${shown.image_width}×${shown.image_height} · ${shown.file_ext.toUpperCase()}`
      : "";

    p.score.textContent = String(shown?.score ?? at.dataset.score ?? "");
    const vote = store.votes.get(id) ?? 0;
    p.upButton.classList.toggle("dbx-active", vote === 1);
    p.upButton.setAttribute("aria-pressed", String(vote === 1));
    p.downButton.classList.toggle("dbx-active", vote === -1);
    p.downButton.setAttribute("aria-pressed", String(vote === -1));
    const favorite = store.favorites.has(id);
    p.favButton.classList.toggle("dbx-active", favorite);
    p.favButton.setAttribute("aria-pressed", String(favorite));
    p.favCount.textContent = shown ? String(shown.fav_count) : "";

    p.openLink.href =
      at.querySelector<HTMLAnchorElement>("a.post-preview-link")?.href ??
      `/posts/${id}`;
    renderSource(shown);
    renderTags(shown);
    renderSound();
  }

  function renderTags(shown: Post | undefined) {
    const { tagsCount, tagsPanel } = parts();
    const groups = shown
      ? TAG_CATEGORIES.map(({ key, label }) => ({
          key,
          label,
          tags: tagsOf(shown, key),
        })).filter((group) => group.tags.length)
      : [];
    tagsCount.textContent = shown
      ? String(groups.reduce((sum, group) => sum + group.tags.length, 0))
      : "";
    if (tagsPanel.hidden) return;

    const id = String(shown?.id ?? null);
    if (tagsPanel.dataset.postId === id) return;
    tagsPanel.dataset.postId = id;
    tagsPanel.scrollTop = 0;
    if (!groups.length) {
      tagsPanel.replaceChildren(
        h("div", {
          class: "dbx-lb-tags-empty",
          text: shown ? "No tags." : "Loading tags…",
        }),
      );
    } else {
      tagsPanel.replaceChildren(
        ...groups.map(({ key, label, tags }) =>
          h("div", { class: "dbx-lb-tag-group" }, [
            h("div", { class: "dbx-lb-tag-heading", text: label }),
            h(
              "div",
              { class: "dbx-lb-tag-list" },
              tags.map((tag) =>
                h("a", {
                  class: `dbx-lb-tag dbx-lb-tag-${key}`,
                  href: `/posts?tags=${encodeURIComponent(tag)}`,
                  text: tag.replace(/_/g, " "),
                }),
              ),
            ),
          ]),
        ),
      );
    }
    positionTags();
  }

  // Over the Tags button, its right edge at the button's, within the window.
  function positionTags() {
    if (!built || built.tagsPanel.hidden) return;
    const { root, tagsButton, tagsPanel } = built;
    const rect = tagsButton.getBoundingClientRect();
    const viewport = root.clientWidth;
    const style = tagsPanel.style;
    style.bottom = `${root.clientHeight - rect.top + 8}px`;
    style.maxHeight = `${Math.max(120, rect.top - 16)}px`;
    style.maxWidth = `${Math.min(36 * 16, viewport - 16)}px`;
    const width = tagsPanel.offsetWidth;
    style.left = `${Math.max(8, Math.min(rect.right - width, viewport - width - 8))}px`;
  }

  function showTags() {
    const { tagsButton, tagsPanel } = parts();
    clearTimeout(tagsTimer);
    if (!tagsPanel.hidden) return;
    tagsPanel.hidden = false;
    delete tagsPanel.dataset.postId;
    tagsButton.setAttribute("aria-expanded", "true");
    renderTags(post());
  }

  function hideTagsSoon() {
    clearTimeout(tagsTimer);
    tagsTimer = setTimeout(hideTags, 200);
  }

  function hideTags() {
    if (!built) return;
    clearTimeout(tagsTimer);
    tagsPinned = false;
    built.tagsPanel.hidden = true;
    built.tagsButton.setAttribute("aria-expanded", "false");
  }

  function toggleTags() {
    if (!parts().tagsPanel.hidden && tagsPinned) {
      hideTags();
      return;
    }
    tagsPinned = true;
    showTags();
  }

  function renderSource(shown: Post | undefined) {
    const { sourceLink, sourceHost, copyButton } = parts();
    share?.render(shown);
    const url = sourceUrl(shown);
    let host = "";
    try {
      host = url ? new URL(url).hostname.replace(/^www\./, "") : "";
    } catch {
      host = "";
    }
    sourceLink.hidden = !host;
    copyButton.hidden = !host;
    if (!host || !url || source === url) return;
    source = url;
    sourceLink.href = url;
    sourceLink.title = `Open source in a new tab: ${url}`;
    sourceHost.textContent = host;
    resetCopyButton();
  }

  async function copySource() {
    const { sourceLink, copyButton } = parts();
    const url = source;
    if (!url || sourceLink.hidden) return;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      toast("Could not copy the source link.", "error");
      return;
    }
    clearTimeout(copyTimer);
    copyButton.replaceChildren(icon(Check));
    copyButton.classList.add("dbx-active");
    copyButton.title = "Copied";
    copyTimer = setTimeout(resetCopyButton, 1500);
  }

  function resetCopyButton() {
    const { copyButton } = parts();
    clearTimeout(copyTimer);
    copyButton.replaceChildren(icon(Copy));
    copyButton.classList.remove("dbx-active");
    copyButton.title = "Copy source link";
  }

  function renderSound() {
    const { soundButton } = parts();
    soundButton.hidden = !isVideo(media);
    if (!isVideo(media)) return;
    const muted = media.muted;
    soundButton.replaceChildren(
      icon(muted ? VolumeX : Volume2),
      muted ? "Muted" : "Sound",
    );
    soundButton.setAttribute("aria-pressed", String(!muted));
  }

  function toggleSound() {
    if (!isVideo(media)) return;
    media.muted = !media.muted;
    if (!media.muted && media.volume === 0) media.volume = 1;
  }

  async function act(action: (id: number) => Promise<void>) {
    if (!isOpen || !user.signedIn) return;
    const id = postId(article());
    const pending = action(id);
    render();
    try {
      await pending;
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), "error");
    }
    if (isOpen && postId(article()) === id) render();
  }

  function togglePlay() {
    if (!isVideo(media)) return;
    if (media.paused) media.play().catch(() => undefined);
    else media.pause();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (!isOpen) return;
    const onControl =
      event.target instanceof Element &&
      !!event.target.closest(".dbx-lb button, .dbx-lb a");
    const what = keyAction(event, onControl);
    if (what === "pass") return;
    // Every other key too, so that the site's own shortcuts do nothing behind it.
    event.stopImmediatePropagation();
    if (!what.action) return;
    event.preventDefault();
    const { tagsPanel, openLink } = parts();
    switch (what.action) {
      case "previous":
        go(-1);
        break;
      case "next":
        go(1);
        break;
      case "escape":
        if (tagsPanel.hidden) close();
        else hideTags();
        break;
      case "tags":
        toggleTags();
        break;
      case "close":
        close();
        break;
      case "openPost":
        navigate(openLink.href);
        break;
      case "playPause":
        togglePlay();
        break;
      case "favorite":
        void act((id) => store.toggleFavorite(id));
        break;
      case "upvote":
        void act((id) => store.vote(id, 1));
        break;
      case "downvote":
        void act((id) => store.vote(id, -1));
        break;
      case "sound":
        toggleSound();
        break;
    }
  }

  function preloadAround() {
    const plan = preloadPlan(
      list.map((at) => store.posts.get(postId(at))),
      index,
      kept.preloadRange,
    );
    const wantedImages = new Set(plan.images.map((wanted) => wanted.id));
    const wantedVideos = new Set(plan.videos.map((wanted) => wanted.id));

    for (const [id, image] of preloadedImages) {
      if (wantedImages.has(id)) continue;
      image.removeAttribute("src");
      preloadedImages.delete(id);
    }
    for (const [id, video] of preloadedVideos) {
      if (wantedVideos.has(id)) continue;
      destroyVideo(video);
      preloadedVideos.delete(id);
    }

    for (const wanted of plan.images) {
      if (preloadedImages.has(wanted.id)) continue;
      const image = new Image();
      image.decoding = "async";
      image.src =
        imageUrl(
          wanted,
          fit(wanted.image_width || 1, wanted.image_height || 1).width,
          kept.imageQuality,
        ) ?? "";
      preloadedImages.set(wanted.id, image);
    }
    for (const wanted of plan.videos) {
      if (preloadedVideos.has(wanted.id) || media?.dataset.postId === String(wanted.id))
        continue;
      const video = h("video");
      video.preload = "auto";
      video.muted = true;
      video.src = wanted.large_file_url ?? wanted.file_url ?? "";
      preloadedVideos.set(wanted.id, video);
    }
  }

  function clearPreloads() {
    for (const image of preloadedImages.values()) image.removeAttribute("src");
    for (const video of preloadedVideos.values()) destroyVideo(video);
    preloadedImages.clear();
    preloadedVideos.clear();
  }

  return {
    get isOpen() {
      return isOpen;
    },
    open,
    close,
  };
}
