// When X has answered what its page asked of it: the page may be left then,
// and nothing that the steps did is cut off (#99). X's page shows a like as
// its request goes, so a step that is done may be on its way still.
//
// The page's own requests are seen as the browser notes them once they are
// answered (`PerformanceObserver`), by the end of their address alone. The
// names are those X's client has long been known to ask by, not seen here:
// where X names one otherwise, it is never seen, and whoever waits goes by
// its own time.
import type { Step } from "./steps";

/** What X's client asks for each step, and to take it back. */
const ENDS: Record<Step, readonly string[]> = {
  like: ["/FavoriteTweet", "/UnfavoriteTweet"],
  repost: ["/CreateRetweet", "/DeleteRetweet"],
  follow: ["/friendships/create.json"],
};

export type Requests = {
  /** Once X has answered the request of each step of `steps`, since this began. */
  answered(steps: readonly Step[]): Promise<void>;
  stop(): void;
};

/** Note what X answers its page from now on. */
export function watchRequests(): Requests {
  const seen = new Set<Step>();
  let heard: () => void = () => undefined;
  const observer = new PerformanceObserver((list) => {
    for (const { name } of list.getEntries()) {
      const path = URL.parse(name)?.pathname ?? "";
      for (const step of ["like", "repost", "follow"] as const)
        if (ENDS[step].some((end) => path.endsWith(end))) seen.add(step);
    }
    heard();
  });
  observer.observe({ type: "resource" });
  return {
    answered: (steps) =>
      new Promise((resolve) => {
        heard = () => {
          if (steps.every((step) => seen.has(step))) resolve();
        };
        heard();
      }),
    stop: () => observer.disconnect(),
  };
}
