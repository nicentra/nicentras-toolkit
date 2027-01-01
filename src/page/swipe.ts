// A finger's swipe to the side over something in a site's page.

/** Tell `swiped` of each swipe to the side over `element`: 1 to the left, which goes on, −1 to the right. */
export function onSwipe(element: HTMLElement, swiped: (step: 1 | -1) => void): void {
  let start: { x: number; y: number } | null = null;
  element.addEventListener(
    "touchstart",
    (event) => {
      const touch = event.changedTouches[0];
      if (touch) start = { x: touch.clientX, y: touch.clientY };
    },
    { passive: true },
  );
  element.addEventListener(
    "touchend",
    (event) => {
      const touch = event.changedTouches[0];
      const from = start;
      start = null;
      if (!touch || !from) return;
      const dx = touch.clientX - from.x;
      const dy = touch.clientY - from.y;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5)
        swiped(dx < 0 ? 1 : -1);
    },
    { passive: true },
  );
}
