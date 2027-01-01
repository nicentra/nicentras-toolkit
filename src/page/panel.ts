// A panel over a button of a bar at the foot of a preview, as the tags are
// shown: while the pointer is on the button or on the panel, or until it is
// closed once a click or a key pinned it. What is in it, and how it looks,
// is the tool's. Where it is opened by something else than a button (the
// artists' names, which are links), the tool says when the pointer is on that.

/** How long the pointer may be off both before an unpinned panel closes, in ms. */
const LINGER = 200;

export type Panel = {
  readonly isOpen: boolean;
  /** Whether a click or a key pinned it open. */
  readonly isPinned: boolean;
  show(): void;
  hide(): void;
  /** Close it in a moment, unless it is pinned or the pointer comes to it: the pointer left what opened it. */
  leave(): void;
  /** Pin it open, or close it where it is pinned. */
  toggle(): void;
  /** Put it over its button, one edge at the button's (`edge`), within the window. */
  position(): void;
};

export function panelOver({
  button,
  over = () => button as HTMLElement,
  edge = "right",
  gap = 8,
  panel,
  root,
  maxWidth,
  onShow,
}: {
  /**
   * The button, whose `aria-expanded` says whether the panel is open, and
   * which opens it under the pointer. Without one, the tool opens it.
   */
  button?: HTMLElement;
  /** What it stands over as it is positioned: the button, unless said. */
  over?: () => HTMLElement;
  /** Which of its edges is at that of what it stands over. */
  edge?: "left" | "right";
  /** How far above it, in px. */
  gap?: number;
  /** The panel, `position: fixed`, and `hidden` while it is closed. */
  panel: HTMLElement;
  /** What both are in, which covers the window: a press elsewhere in it closes a pinned panel. */
  root: HTMLElement;
  /** How wide it is at most, in px. */
  maxWidth: number;
  /** Told as it opens, to fill it; it is positioned after. */
  onShow: () => void;
}): Panel {
  let pinned = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function position() {
    if (panel.hidden) return;
    const rect = over().getBoundingClientRect();
    const viewport = root.clientWidth;
    const style = panel.style;
    style.bottom = `${root.clientHeight - rect.top + gap}px`;
    style.maxHeight = `${Math.max(120, rect.top - gap - 8)}px`;
    style.maxWidth = `${Math.min(maxWidth, viewport - 16)}px`;
    const width = panel.offsetWidth;
    const left = edge === "left" ? rect.left : rect.right - width;
    style.left = `${Math.max(8, Math.min(left, viewport - width - 8))}px`;
  }

  function show() {
    clearTimeout(timer);
    if (!panel.hidden) return;
    panel.hidden = false;
    button?.setAttribute("aria-expanded", "true");
    onShow();
    position();
  }

  function hide() {
    clearTimeout(timer);
    pinned = false;
    panel.hidden = true;
    button?.setAttribute("aria-expanded", "false");
  }

  function leave() {
    if (pinned) return;
    clearTimeout(timer);
    timer = setTimeout(hide, LINGER);
  }

  function toggle() {
    if (!panel.hidden && pinned) {
      hide();
      return;
    }
    pinned = true;
    show();
  }

  for (const el of button ? [button, panel] : [panel]) {
    el.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse") show();
    });
    el.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "mouse") leave();
    });
  }
  root.addEventListener("pointerdown", (event) => {
    const target = event.target as Node;
    if (pinned && !panel.contains(target) && !button?.contains(target)) hide();
  });

  return {
    get isOpen() {
      return !panel.hidden;
    },
    get isPinned() {
      return pinned;
    },
    show,
    hide,
    leave,
    toggle,
    position,
  };
}
