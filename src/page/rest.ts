// The pointer resting on something in a site's page, as a thumbnail that
// opens a preview: what each tool's preview does alike, whatever it opens
// and looks like.

export type Resting = {
  /** Let go of a rest under way. */
  cancel(): void;
  /**
   * Keep what is under the pointer from counting again until the pointer has
   * left it: what was opened by resting on it was closed.
   */
  suppressUnderPointer(): void;
};

/**
 * Tell `rested` once the pointer, a mouse, has rested for `delay` ms on
 * something that `target` finds for the element under it. Leaving it, or
 * going on to another, begins anew.
 */
export function onRest<T extends Element>({
  target,
  allowed,
  delay,
  begins,
  leaves,
  rested,
  signal,
}: {
  /** What the pointer is on where it is on `element`, or null where that is nothing it may rest on. */
  target: (element: Element) => T | null;
  /** Whether resting counts now. */
  allowed: () => boolean;
  /** How long the pointer rests first, in ms, as it is now. */
  delay: () => number;
  /** Told as the pointer comes to rest on something. */
  begins?: (on: T) => void;
  /** Told as that ends before it has rested for as long: the pointer left it, or the rest was let go of. */
  leaves?: (on: T) => void;
  rested: (on: T) => void;
  /** Takes the listeners away once it is aborted, and lets go of a rest that is under way: a test's. */
  signal?: AbortSignal;
}): Resting {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hovered: T | null = null;
  let suppressed: T | null = null;
  const pointer = { x: -1, y: -1 };

  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
    const left = hovered;
    hovered = null;
    if (left) leaves?.(left);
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
      if (event.pointerType !== "mouse" || !allowed()) return;
      const on = event.target instanceof Element ? target(event.target) : null;
      if (!on || on === hovered || on === suppressed) return;
      cancel();
      hovered = on;
      begins?.(on);
      timer = setTimeout(() => {
        timer = undefined;
        hovered = null;
        rested(on);
      }, delay());
    },
    { signal },
  );

  document.addEventListener(
    "pointerout",
    (event) => {
      const leaving = (on: Element | null) =>
        on &&
        !(event.relatedTarget instanceof Node && on.contains(event.relatedTarget));
      if (leaving(suppressed)) suppressed = null;
      if (leaving(hovered)) cancel();
    },
    { signal },
  );

  signal?.addEventListener("abort", cancel);

  return {
    cancel,
    suppressUnderPointer() {
      cancel();
      const under = document.elementFromPoint(pointer.x, pointer.y);
      suppressed = under ? target(under) : null;
    },
  };
}
