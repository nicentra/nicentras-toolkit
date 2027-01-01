// Waiting for something in a site's page, as a tool's part in it does: it is
// looked for now, and whenever the page changes. No timer asks again and
// again: in a page that is not shown, as the background script's hidden tab,
// Firefox has a timer come once a second at most (#99), while a
// `MutationObserver` hears of a change at once. The one timer is for giving
// up, which may then come up to a second late.

/**
 * What `look` sees once it sees anything: now, or as the page changes
 * (`on`: the document, or a part of it); null once `ms` are up.
 */
export function until<T>(
  look: () => T | null | undefined | false,
  ms: number,
  on: Node = document,
): Promise<T | null> {
  const seen = look();
  if (seen) return Promise.resolve(seen);
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      const now = look();
      if (now) end(now);
    });
    const timer = setTimeout(() => end(look() || null), ms);
    function end(now: T | null) {
      observer.disconnect();
      clearTimeout(timer);
      resolve(now);
    }
    observer.observe(on, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
}
