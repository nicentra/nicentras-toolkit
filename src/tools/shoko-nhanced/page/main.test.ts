import { beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { hstreamPage } from "../../../test/anime-sites";
import { promised } from "../../../test/browser";
import { showPage } from "../../../test/show-page";
import type { Page } from "../sites";
import { SETTLE, start as startPart } from "./main";

/** What the page's part said to the background script, in order. */
let said: Page[];

/** Put the document at an address of hstream.moe's, as its page is. */
const at = (path: string) => {
  const happy = window as unknown as { happyDOM: { setURL(url: string): void } };
  happy.happyDOM.setURL(`https://hstream.moe${path}`);
};

const episode = (n: number, heading = `Neko to Denchi - ${n}`) => ({
  path: `/hentai/neko-to-denchi-${n}`,
  html: hstreamPage("neko-to-denchi", heading, "猫と電池"),
});

let stop = () => {};
const start = () => {
  stop = startPart();
};

beforeEach(() => {
  const before = location.href;
  said = [];
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.spyOn(promised.runtime, "sendMessage").mockImplementation(async (message) => {
    const { tool, ask, page } = message as { tool: string; ask: string; page: Page };
    if (tool === "shoko-nhanced" && ask === "page") said.push(page);
    return null;
  });
  return () => {
    stop();
    vi.useRealTimers();
    (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(
      before,
    );
  };
});

/** What the page goes on to, without a load: its address, and a moment later what it draws. */
async function goOn({ path, html }: { path: string; html: string }) {
  at(path);
  showPage(html);
  await vi.advanceTimersByTimeAsync(SETTLE);
}

describe("a page's part", () => {
  it("says what the page is, once, and draws nothing in it", async () => {
    const { path, html } = episode(1);
    at(path);
    showPage(html);
    const before = document.documentElement.outerHTML;

    start();
    document.body.append("An advertisement");
    await vi.advanceTimersByTimeAsync(SETTLE * 4);

    expect(said).toEqual([
      {
        url: "https://hstream.moe/hentai/neko-to-denchi-1",
        heading: "Neko to Denchi - 1",
        headingLink: "https://hstream.moe/hentai/neko-to-denchi",
        titles: ["猫と電池"],
        rating: null,
      },
    ]);
    expect(document.documentElement.outerHTML).toBe(
      before.replace("</body>", "An advertisement</body>"),
    );
  });

  it("says it again as the page goes on without a load, until it is about none", async () => {
    at("/search");
    showPage("<h1>Search</h1>");
    start();
    await goOn(episode(1));
    await goOn(episode(2));
    await goOn({ path: "/search", html: "<h1>Search</h1>" });
    await goOn({ path: "/search?page=2", html: "<h1>Search, page 2</h1>" });

    expect(said.map(({ url }) => url.replace("https://hstream.moe", ""))).toEqual([
      "/hentai/neko-to-denchi-1",
      "/hentai/neko-to-denchi-2",
      "/search",
    ]);
  });

  it("says it again where 'Back' shows the page as it was", () => {
    const { path, html } = episode(1);
    at(path);
    showPage(html);
    start();
    const shown = (persisted: boolean) =>
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));
    shown(false);
    expect(said).toHaveLength(1);
    shown(true);
    expect(said).toHaveLength(2);
  });

  it("answers the background script alone with what the page is", async () => {
    const { path, html } = episode(1);
    at(path);
    showPage(html);
    start();
    const ask = async (message: unknown, sender: object) => {
      const answers = await fakeBrowser.runtime.onMessage.trigger(
        message,
        sender,
        () => undefined,
      );
      return (await answers.find((answer) => answer !== undefined)) as unknown;
    };
    const say = { tool: "shoko-nhanced", ask: "say" };
    const background = {
      id: fakeBrowser.runtime.id,
      url: browser.runtime.getURL("/" as "/popup.html"),
    };

    expect(await ask(say, background)).toEqual(said[0]);
    for (const [message, sender] of [
      [say, { ...background, id: "another@example.org" }],
      [say, { ...background, url: "https://hstream.moe/" }],
      [say, { ...background, tab: { id: 1 } }],
      [{ ...say, tool: "twitter-nhanced" }, background],
      [{ ...say, ask: "share" }, background],
      [{ ...say, id: "1" }, background],
      ["say", background],
    ] as const)
      expect(await ask(message, sender)).toBeUndefined();
  });
});
