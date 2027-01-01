// A picture fitted into the part of a preview that holds it.

/**
 * How large a picture of `width` by `height` is shown in `stage`, within its
 * padding and in the picture's own proportions: never larger than the
 * picture itself, unless `capAtNatural` is off, as for a thumbnail that
 * stands in for it.
 */
export function fit(
  stage: HTMLElement,
  width: number,
  height: number,
  capAtNatural = true,
): { width: number; height: number } {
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
