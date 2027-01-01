import { afterEach, describe, expect, it } from "vitest";
import {
  PIXIV_FEED,
  PIXIV_FEED_PATH,
  type PixivWork,
  standInPixiv,
} from "../../../../test/pixiv";
import type { PixivListBehaviour } from "../../../../test/pixiv-list";
import { showPixiv } from "../../../../test/pixiv-page";
import { workOf } from "./list";
import { turnPage } from "./turn";

const TIMES = { wait: 400, look: 5 };

let stop: () => void = () => undefined;
afterEach(() => stop());

const onFeed = (
  path = PIXIV_FEED_PATH,
  feed = PIXIV_FEED,
  behaviour: PixivListBehaviour = { pageAfter: 60 },
) => {
  stop = showPixiv(standInPixiv({ feed }), { path, behaviour });
};

/** The work the preview goes on at. */
async function turned(step: 1 | -1, signal = new AbortController().signal) {
  const link = await turnPage(step, { signal, times: TIMES });
  return link && workOf(link);
}

describe("a turn of the page", () => {
  it("goes on at the next page's first work, once pixiv has drawn it", async () => {
    onFeed();
    expect(await turned(1)).toBe("9201");
    expect(document.location.search).toBe("?p=2");
  });

  it("goes back to the previous page's last", async () => {
    onFeed(`${PIXIV_FEED_PATH}?p=2`);
    expect(await turned(-1)).toBe("9104");
  });

  it("passes over a work that newer ones moved on to the next page", async () => {
    const [first = [], second = []] = PIXIV_FEED;
    const moved = [first.at(-1) as PixivWork, ...second];
    onFeed(undefined, [first, moved]);
    expect(await turned(1)).toBe("9201");
  });

  it("gives up where pixiv draws none in time, or the preview was closed", async () => {
    onFeed(undefined, undefined, { pageAfter: null });
    expect(await turned(1)).toBeNull();

    onFeed();
    const closed = new AbortController();
    const turning = turned(1, closed.signal);
    closed.abort();
    expect(await turning).toBeNull();
  });

  it("goes nowhere from the last page", async () => {
    onFeed(`${PIXIV_FEED_PATH}?p=2`);
    expect(await turned(1)).toBeNull();
    expect(document.location.search).toBe("?p=2");
  });
});
