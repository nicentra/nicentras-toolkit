import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { madeImages } from "../../../../test/images";
import {
  PIXIV_FEED,
  PIXIV_FEED_PATH,
  type PixivStandIn,
  type PixivWork,
  standInPixiv,
} from "../../../../test/pixiv";
import { feedItem, type PixivListBehaviour } from "../../../../test/pixiv-list";
import { showPixiv } from "../../../../test/pixiv-page";
import { pixivPicture } from "../../../../test/pixiv-works";
import type { askFollow } from "../../follow";
import { DEFAULTS, type Settings } from "../../settings";
import { heartOf, thumbnails } from "./list";
import { startPreview } from "./preview";

const [HILLS, HARBOUR, WINDMILL, TOWER] = PIXIV_FEED[0] as [
  PixivWork,
  PixivWork,
  PixivWork,
  PixivWork,
];
const TIMES = { step: 500, look: 5, ask: 10, again: 60 };
/** How long a work is looked at before the next one is gone to at leisure. */
const GLANCE = 40;

const stops: (() => void)[] = [];
let scrolled: string[] = [];

beforeEach(() => {
  scrolled = [];
  // happy-dom lays nothing out: a thumbnail is in the window unless a test says otherwise.
  Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
    scrolled.push(this.getAttribute("href") ?? "");
  };
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  for (const toast of document.querySelectorAll(".pnx-toasts")) toast.remove();
  vi.useRealTimers();
});

/** The feed with the preview over it, opened at `at` unless that is null. */
async function preview({
  pixiv = standInPixiv({ following: [HILLS.userId] }),
  values = {},
  path = PIXIV_FEED_PATH,
  signedIn = true,
  behaviour = { pageAfter: 40 },
  at = 9101 as number | null,
}: {
  pixiv?: PixivStandIn;
  values?: Partial<Settings>;
  path?: string;
  signedIn?: boolean;
  behaviour?: PixivListBehaviour;
  at?: number | null;
} = {}) {
  stops.push(showPixiv(pixiv, { path, signedIn, behaviour }));
  const kept: Settings = { ...DEFAULTS, hoverDelay: 0, ...values };
  const copy = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
  const follow = vi.fn<typeof askFollow>().mockResolvedValue("done");
  const openSettings = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const navigate = vi.fn<(url: string) => void>();
  const stop = new AbortController();
  stops.push(() => stop.abort());
  const { lightbox, refresh } = startPreview({
    kept,
    copy,
    follow,
    openSettings,
    navigate,
    times: TIMES,
    turnTimes: { wait: 300, look: 5 },
    glance: GLANCE,
    signal: stop.signal,
  });
  if (at !== null) {
    hover(at);
    await vi.waitFor(() => expect(shown()).toContain(String(at)));
  }
  return { pixiv, kept, copy, follow, openSettings, navigate, lightbox, refresh };
}

const link = (id: number) =>
  thumbnails().find((each) => each.href.endsWith(`/${id}`)) as HTMLAnchorElement;
const over = (on: Element) =>
  on.dispatchEvent(
    new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }),
  );
const hover = (id: number) => over(link(id).querySelector("img") as Element);
const press = (...keys: string[]) => {
  for (const key of keys) fireEvent.keyDown(document.body, { key });
};
const dialog = () => screen.getByRole("dialog", { name: "Artwork preview" });
const button = (name: string | RegExp) =>
  within(dialog()).getByRole("button", { name });
const find = (selector: string) => dialog().querySelector<HTMLElement>(selector);
/** The address of the picture on the stage: the topmost. */
const shown = () =>
  [...document.querySelectorAll<HTMLImageElement>("img.pnx-lb-media")]
    .at(-1)
    ?.getAttribute("src") ?? "";
/** What the bar says on the left, the parts that are shown. */
const bar = () =>
  [...(find(".pnx-lb-known")?.children ?? [])]
    .filter((part) => !(part as HTMLElement).hidden)
    .map((part) => part.textContent);
const message = () => find(".pnx-lb-message")?.textContent;
const regular = (id: number, page = 0) =>
  pixivPicture(
    PIXIV_FEED.flat().find((work) => work.id === id) ?? { ...HILLS, id },
    page,
  );
const toasts = () =>
  [...document.querySelectorAll(".pnx-toasts .pnx-toast")].map(
    (toast) => toast.textContent,
  );
/** Which of the toasts say what was not done, in the look of that. */
const fellShort = () =>
  [...document.querySelectorAll(".pnx-toasts .pnx-toast")].map((toast) =>
    toast.classList.contains("pnx-failed"),
  );
const asked = (pixiv: PixivStandIn) =>
  pixiv.asked
    .map(({ path }) => path)
    .filter((path) => path.startsWith("/ajax/illust/"));
const rest = (ms = GLANCE * 1.5) => new Promise((resolve) => setTimeout(resolve, ms));

describe("opening the preview", () => {
  it("waits the hover delay on a thumbnail", async () => {
    const { lightbox } = await preview({ at: null, values: { hoverDelay: 400 } });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    hover(9102);
    vi.advanceTimersByTime(399);
    expect(lightbox.isOpen).toBe(false);
    vi.advanceTimersByTime(1);
    expect(lightbox.isOpen).toBe(true);
  });

  it("loads the work once the pointer has rested a moment, so that it opens with its picture", async () => {
    const { pixiv, lightbox } = await preview({
      at: null,
      values: { hoverDelay: 1000 },
    });
    const { images } = madeImages();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    hover(9102);
    vi.advanceTimersByTime(149);
    expect(asked(pixiv)).toEqual([]);
    vi.advanceTimersByTime(1);
    // Its picture begins before pixiv has said where it is.
    expect(images.map(({ address }) => address)).toEqual([regular(9102)]);
    await vi.waitFor(() =>
      expect(asked(pixiv)).toEqual(["/ajax/illust/9102", "/ajax/illust/9102/pages"]),
    );

    vi.advanceTimersByTime(850);
    expect(lightbox.isOpen).toBe(true);
    expect(shown()).toBe(regular(9102));
    expect(bar()).toContain("1 / 5");
  });

  it("asks nothing for a pointer that only passes over thumbnails, or where nothing is loaded ahead", async () => {
    const { pixiv, kept } = await preview({ at: null, values: { hoverDelay: 1000 } });
    const { images } = madeImages();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const leave = (id: number) =>
      link(id).dispatchEvent(
        new PointerEvent("pointerout", {
          bubbles: true,
          pointerType: "mouse",
          relatedTarget: document.body,
        }),
      );

    for (const id of [9101, 9102, 9103]) {
      hover(id);
      vi.advanceTimersByTime(140);
    }
    leave(9103);
    vi.advanceTimersByTime(900);
    kept.preloadRange = 0;
    hover(9104);
    vi.advanceTimersByTime(900);
    expect(asked(pixiv)).toEqual([]);
    expect(images).toEqual([]);
    leave(9104);

    // One left before the preview opened is let go of.
    kept.preloadRange = 5;
    hover(9101);
    vi.advanceTimersByTime(900);
    expect(images[0]?.image).toHaveAttribute("src");
    leave(9101);
    expect(images[0]?.image).not.toHaveAttribute("src");
  });

  it("does not open from a title, pixiv's heart, or with the hover turned off", async () => {
    const { lightbox, kept, refresh } = await preview({
      at: null,
      values: { hoverDelay: 50 },
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const item = link(9101).closest("li") as HTMLElement;

    over(item.querySelector('[data-ga4-label="title_link"]') as Element);
    vi.advanceTimersByTime(100);
    over(item.querySelector("svg") as Element);
    vi.advanceTimersByTime(100);
    expect(lightbox.isOpen).toBe(false);

    hover(9101);
    kept.hoverPreview = false;
    refresh();
    vi.advanceTimersByTime(100);
    hover(9102);
    vi.advanceTimersByTime(100);
    expect(lightbox.isOpen).toBe(false);
  });

  it("does not open again at the thumbnail under the pointer until the pointer has left it", async () => {
    const { lightbox } = await preview();
    document.elementFromPoint = () => link(9101);
    press("Escape");
    expect(lightbox.isOpen).toBe(false);

    hover(9101);
    await rest();
    expect(lightbox.isOpen).toBe(false);

    link(9101).dispatchEvent(
      new PointerEvent("pointerout", {
        bubbles: true,
        pointerType: "mouse",
        relatedTarget: document.body,
      }),
    );
    hover(9101);
    await vi.waitFor(() => expect(lightbox.isOpen).toBe(true));
  });

  it("closes with the button and with a click beside the picture, and not on it", async () => {
    const { lightbox } = await preview();
    fireEvent.click(find(".pnx-lb-frame") as Element);
    expect(lightbox.isOpen).toBe(true);
    fireEvent.click(find(".pnx-lb-stage") as Element);
    expect(lightbox.isOpen).toBe(false);

    lightbox.open(link(9101));
    fireEvent.click(button("Close (Esc)"));
    expect(lightbox.isOpen).toBe(false);
  });
});

describe("what the preview says of a work", () => {
  it("is its place, pixiv's page, its title, artist and size", async () => {
    await preview();
    expect(bar()).toEqual([
      "1 / 4",
      "Page 1",
      HILLS.title,
      HILLS.userName,
      "1600×1000",
    ]);
    expect(
      within(dialog()).getByRole("link", { name: HILLS.userName }),
    ).toHaveAttribute("href", `/en/users/${HILLS.userId}`);
    expect(find(".pnx-lb-strip")).not.toBeVisible();
  });

  it("says R-18 and AI where pixiv does", async () => {
    await preview({ at: 9104 });
    expect(bar()).toEqual([
      "4 / 4",
      "Page 1",
      TOWER.title,
      TOWER.userName,
      "R-18",
      "AI",
      "900×1600",
    ]);
  });

  it("has the tags over their button, each with its search and its English, on a Japanese pixiv too", async () => {
    await preview({
      pixiv: standInPixiv({ following: [HILLS.userId], lang: "ja" }),
    });
    press("t");
    const tag = screen.getByRole("link", { name: "#風景 scenery" });
    expect(tag).toHaveAttribute("href", `/tags/${encodeURIComponent("風景")}/artworks`);
    expect(screen.getByRole("link", { name: "#朝" })).toBeVisible();
    // Escape closes the tags first, then the preview.
    press("Escape");
    expect(find(".pnx-lb-tags")).not.toBeVisible();
    expect(dialog()).toHaveClass("pnx-open");
  });

  it("links each tag to its entry in pixiv's dictionary, whatever is in the tag", async () => {
    const tags = [
      ["Fate/Grand Order"],
      ["C#"],
      ["何故?"],
      ["風景", "scenery"],
    ] as const;
    await preview({ pixiv: standInPixiv({ feed: [[{ ...HILLS, tags }]] }) });
    press("t");
    const entries = tags.map(([tag]) =>
      screen.getByRole("link", { name: `${tag} in pixiv's dictionary` }),
    );
    expect(entries.map((entry) => entry.getAttribute("href"))).toEqual([
      "https://dic.pixiv.net/a/Fate%2FGrand%20Order",
      "https://dic.pixiv.net/a/C%23",
      "https://dic.pixiv.net/a/%E4%BD%95%E6%95%85%3F",
      "https://dic.pixiv.net/a/%E9%A2%A8%E6%99%AF",
    ]);
    for (const entry of entries) {
      expect(entry).toHaveAttribute("target", "_blank");
      expect(entry).toHaveAttribute("rel", "noopener");
    }
  });

  it("shows the tags alone where their English is turned off, at once, and asks pixiv nothing for it", async () => {
    const { pixiv, kept, refresh } = await preview({
      values: { tagTranslations: false },
    });
    press("t");
    expect(screen.getByRole("link", { name: "#風景" })).toBeVisible();
    await rest(GLANCE * 2);
    const before = pixiv.asked.length;

    kept.tagTranslations = true;
    refresh();
    expect(screen.getByRole("link", { name: "#風景 scenery" })).toBeVisible();
    kept.tagTranslations = false;
    refresh();
    expect(screen.queryByText("scenery")).toBeNull();
    expect(pixiv.asked).toHaveLength(before);
  });

  it("opens the work's page with Enter, and copies its link at the address kept", async () => {
    const { navigate, copy } = await preview({
      values: { linkHost: "www.phixiv.net" },
    });
    press("Enter");
    expect(navigate).toHaveBeenCalledExactlyOnceWith(
      "https://www.pixiv.net/en/artworks/9101",
    );
    fireEvent.click(button("Copy link"));
    expect(copy).toHaveBeenCalledExactlyOnceWith(
      "https://www.phixiv.net/artworks/9101",
    );
    expect(toasts()).toEqual([]);

    copy.mockRejectedValue(new Error("no clipboard"));
    fireEvent.click(button("Copy link"));
    await vi.waitFor(() => expect(toasts()).toEqual(["The link could not be copied."]));
    expect(fellShort()).toEqual([true]);
  });

  it("copies the link of the image shown, from the second on, and says so of that alone", async () => {
    const { copy, kept } = await preview({ at: 9102 });
    press("ArrowDown", "ArrowDown", "ArrowDown");
    await vi.waitFor(() => expect(shown()).toBe(regular(9102, 3)));
    fireEvent.click(button("Copy link"));
    expect(copy).toHaveBeenLastCalledWith("https://www.pixiv.net/artworks/9102#4");
    await vi.waitFor(() =>
      expect(button("Copy link")).toHaveAttribute("title", "Copied"),
    );

    press("ArrowDown");
    expect(button("Copy link")).toHaveAttribute("title", "Copy link");
    kept.linkHost = "www.phixiv.net";
    fireEvent.click(button("Copy link"));
    expect(copy).toHaveBeenLastCalledWith("https://www.phixiv.net/artworks/9102/5");

    // A ugoira, and a work of one image, have no image's link of their own.
    press("ArrowRight");
    fireEvent.click(button("Copy link"));
    expect(copy).toHaveBeenLastCalledWith("https://www.phixiv.net/artworks/9103");
    press("ArrowRight");
    fireEvent.click(button("Copy link"));
    expect(copy).toHaveBeenLastCalledWith("https://www.phixiv.net/artworks/9104");
  });

  it("says where pixiv gives no work, or no file of it, and goes on all the same", async () => {
    const pixiv = standInPixiv({ feed: [[{ ...HILLS, hidden: true }, HARBOUR]] });
    const values = { preloadRange: 0 };
    const { lightbox } = await preview({ pixiv, values, at: null });
    lightbox.open(link(9101));
    await vi.waitFor(() =>
      expect(message()).toBe(
        "The picture isn’t available. Open the artwork to view it.",
      ),
    );
    const answer = pixiv.answer;
    pixiv.answer = () => ({ status: 404, type: "text/plain", body: "" });
    await rest();
    press("ArrowRight");
    await vi.waitFor(() => expect(message()).toBe("Couldn’t load this artwork."));
    pixiv.answer = answer;
    press("ArrowLeft", "ArrowRight");
    await vi.waitFor(() => expect(shown()).toBe(regular(9102)));
    expect(message()).toBe("");
  });
});

describe("going through works and their images", () => {
  it("goes from work to work with ← and →, each at its first image", async () => {
    await preview({ at: 9102 });
    press("ArrowDown");
    await vi.waitFor(() => expect(shown()).toBe(regular(9102, 1)));
    press("ArrowRight");
    await vi.waitFor(() => expect(shown()).toBe(regular(9103)));
    press("ArrowLeft");
    await vi.waitFor(() => expect(shown()).toBe(regular(9102)));
    fireEvent.click(button("Previous work (←)"));
    await vi.waitFor(() => expect(shown()).toBe(regular(9101)));
  });

  it("walks through everything with ↓ alone, and back with ↑", async () => {
    await preview();
    const seen = async (key: string, file: string) => {
      press(key);
      await vi.waitFor(() => expect(shown()).toBe(file));
      await rest();
    };
    for (let page = 0; page < 5; page++) await seen("ArrowDown", regular(9102, page));
    await seen("ArrowDown", regular(9103));
    // Back into the work of several images: at its last.
    await seen("ArrowUp", regular(9102, 4));
    expect(bar()).toContain("5 / 5");
    await seen("ArrowUp", regular(9102, 3));
  });

  it("has a strip of a work's images, the shown one marked, and goes to one clicked", async () => {
    await preview({ at: 9102 });
    const strip = screen.getByRole("group", { name: "Images" });
    const items = within(strip).getAllByRole("button");
    expect(items).toHaveLength(5);
    await vi.waitFor(() =>
      expect(items[2]?.querySelector("img")).toHaveAttribute(
        "src",
        "https://i.pximg.net/c/128x128/img-master/img/9102_p2_square1200.jpg",
      ),
    );
    expect(items[2]?.querySelector("img")).toHaveAttribute("loading", "lazy");
    expect(items[0]).toHaveAttribute("aria-current", "true");

    fireEvent.click(items[2] as Element);
    await vi.waitFor(() => expect(shown()).toBe(regular(9102, 2)));
    expect(items[2]).toHaveAttribute("aria-current", "true");
    expect(items[0]).not.toHaveAttribute("aria-current");
    expect(bar()).toEqual([
      "2 / 4",
      "Page 1",
      HARBOUR.title,
      HARBOUR.userName,
      "800×6000",
      "3 / 5",
    ]);
  });

  it("has arrows at the strip's ends that do what ↑ and ↓ do, past the last image too, and say so", async () => {
    await preview({ at: 9102 });
    expect(button("Previous work (↑)")).toBeVisible();
    for (const page of [1, 2, 3, 4]) {
      fireEvent.click(button("Next image (↓)"));
      await vi.waitFor(() => expect(shown()).toBe(regular(9102, page)));
    }
    fireEvent.click(button("Previous image (↑)"));
    await vi.waitFor(() => expect(shown()).toBe(regular(9102, 3)));
    fireEvent.click(button("Next image (↓)"));
    await vi.waitFor(() => expect(shown()).toBe(regular(9102, 4)));

    fireEvent.click(button("Next work (↓)"));
    await vi.waitFor(() => expect(shown()).toBe(regular(9103)));
    // A work of one image has no strip, and so no such arrows.
    expect(within(dialog()).queryAllByRole("button", { name: /[↑↓]/ })).toEqual([]);
  });

  it("stays open where the strip's arrow went from under the pointer, and the next click comes", async () => {
    const { lightbox } = await preview({ at: 9102 });
    press("ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown");
    await vi.waitFor(() => expect(button("Next work (↓)")).toBeVisible());
    const pointer = { clientX: 1160, clientY: 640 };
    fireEvent.click(button("Next work (↓)"), pointer);
    await vi.waitFor(() => expect(shown()).toBe(regular(9103)));

    const stage = find(".pnx-lb-stage") as Element;
    fireEvent.click(stage, pointer);
    expect(lightbox.isOpen).toBe(true);
    // A click elsewhere beside the picture closes, as ever.
    fireEvent.click(stage, { clientX: 1160, clientY: 500 });
    expect(lightbox.isOpen).toBe(false);
  });

  it("has no arrow where nothing is beyond, and names pixiv's page where that is what comes", async () => {
    await preview({
      pixiv: standInPixiv({ feed: [[HARBOUR], PIXIV_FEED[1] ?? []] }),
      at: 9102,
    });
    expect(screen.queryByRole("button", { name: /^Previous/ })).toBeNull();
    expect(find(".pnx-lb-step")).not.toBeVisible();
    for (let page = 1; page < 5; page++) fireEvent.click(button("Next image (↓)"));
    fireEvent.click(button("Next page (↓)"));
    await vi.waitFor(() => expect(shown()).toBe(regular(9201)));
  });

  it("goes an image on with a notch of the wheel, and nowhere while the page's wheel still turns", async () => {
    const { lightbox } = await preview({ at: null });
    const wheel = (on: Element, deltaY: number, timeStamp: number) => {
      const event = new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaMode: 1,
        deltaY,
      });
      Object.defineProperty(event, "timeStamp", { value: timeStamp });
      on.dispatchEvent(event);
      return event;
    };
    wheel(document.body, 3, performance.now());
    lightbox.open(link(9102));
    await vi.waitFor(() => expect(shown()).toBe(regular(9102)));
    await rest();
    const stage = find(".pnx-lb-stage") as Element;
    const from = performance.now();

    expect(wheel(stage, 3, from).defaultPrevented).toBe(true);
    await rest();
    expect(shown()).toBe(regular(9102));

    wheel(stage, 3, from + 1_000);
    await vi.waitFor(() => expect(shown()).toBe(regular(9102, 1)));
    wheel(stage, -3, from + 2_000);
    await vi.waitFor(() => expect(shown()).toBe(regular(9102)));
  });

  it("brings the thumbnail of the work shown into the window behind it", async () => {
    await preview();
    expect(scrolled).toEqual([]);
    link(9102).getBoundingClientRect = () => new DOMRect(0, 5_000, 184, 184);
    link(9103).getBoundingClientRect = () => new DOMRect(0, 400, 184, 184);

    press("ArrowRight", "ArrowRight");

    expect(scrolled).toEqual(["/en/artworks/9102"]);
  });

  it("goes on into works that pixiv added to the list meanwhile", async () => {
    await preview({
      at: 9104,
      path: `${PIXIV_FEED_PATH}?p=1`,
      values: { crossPage: false },
    });
    expect(screen.queryByRole("button", { name: /Next/ })).toBeNull();
    document
      .querySelector(".sc-list ul")
      ?.insertAdjacentHTML("beforeend", feedItem({ ...HILLS, id: 9001 }));

    // It is seen by itself: the arrow and the count follow.
    await vi.waitFor(() => expect(bar()[0]).toBe("4 / 5"));
    fireEvent.click(button("Next work (→)"));
    await vi.waitFor(() => expect(shown()).toBe(regular(9001)));
  });

  it("keeps every key from pixiv's own shortcuts while it is open", async () => {
    const { lightbox } = await preview();
    const heard = vi.fn();
    document.addEventListener("keydown", heard);
    press("b", "t", "ArrowDown");
    expect(heard).not.toHaveBeenCalled();
    lightbox.close();
    press("b");
    expect(heard).toHaveBeenCalledOnce();
    document.removeEventListener("keydown", heard);
  });
});

describe("what pixiv is asked", () => {
  /** A feed of `count` works of one image, from 9301 on, but for what `of` says of a place. */
  const long = (count: number, of: Record<number, Partial<PixivWork>> = {}) =>
    standInPixiv({
      feed: [
        Array.from({ length: count }, (_, at) => ({
          id: 9301 + at,
          title: `Work ${at + 1}`,
          userId: HILLS.userId,
          userName: HILLS.userName,
          ...of[at],
        })),
      ],
    });
  /** How many questions each `key` pressed cost pixiv, one after the other, at leisure. */
  const costs = async (pixiv: PixivStandIn, ...keys: string[]) => {
    const each: number[] = [];
    for (const key of keys) {
      const before = asked(pixiv).length;
      press(key);
      await rest();
      each.push(asked(pixiv).length - before);
    }
    return each;
  };

  it("is the work shown and five on, then one more with each work gone on by, and none going back", async () => {
    const pixiv = long(14);
    await preview({ pixiv, at: 9301 });
    await rest();
    expect(asked(pixiv)).toEqual(
      [9301, 9302, 9303, 9304, 9305, 9306].map((id) => `/ajax/illust/${id}`),
    );
    const next = Array.from({ length: 6 }, () => "ArrowRight");
    expect(await costs(pixiv, ...next)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(await costs(pixiv, "ArrowLeft", "ArrowLeft", "ArrowRight")).toEqual([
      0, 0, 0,
    ]);
    // At the list's end there is no more to ask.
    expect(await costs(pixiv, ...next)).toEqual([0, 1, 1, 0, 0, 0]);
    expect(asked(pixiv)).toHaveLength(14);
  });

  it("is the works the way the owner goes, once they turn back too", async () => {
    const pixiv = long(14);
    await preview({ pixiv, at: 9308 });
    await rest();
    expect(await costs(pixiv, "ArrowLeft")).toEqual([4]);
    expect(asked(pixiv).slice(-4)).toEqual(
      [9305, 9304, 9303, 9302].map((id) => `/ajax/illust/${id}`),
    );
  });

  it("is the images of a work, and the frames of a ugoira, once as well, as it is the next", async () => {
    const images = [
      [800, 600],
      [800, 600],
      [800, 600],
    ] as const;
    const pixiv = long(5, { 2: { images }, 3: { frames: [80, 80] } });
    await preview({ pixiv, at: 9301, values: { preloadRange: 1 } });
    await rest();
    expect(asked(pixiv)).toHaveLength(2);
    const next = Array.from({ length: 3 }, () => "ArrowRight");
    expect(await costs(pixiv, ...next)).toEqual([2, 2, 1]);
    expect(asked(pixiv).slice(2)).toEqual([
      "/ajax/illust/9303",
      "/ajax/illust/9303/pages",
      "/ajax/illust/9304",
      "/ajax/illust/9304/ugoira_meta",
      "/ajax/illust/9305",
    ]);
  });

  it("is nothing ahead for a while once pixiv refused, and what is gone to all the same", async () => {
    const pixiv = long(14);
    const answer = pixiv.answer;
    pixiv.answer = (request) => {
      const given = answer(request);
      const refused = /^\/ajax\/illust\/930[2-9]/.test(request.path);
      return refused ? { status: 429, type: "text/plain", body: "" } : given;
    };
    await preview({ pixiv, at: 9301 });
    await rest();
    // Four at a time: the fifth is never asked.
    expect(asked(pixiv)).toHaveLength(5);

    pixiv.answer = answer;
    press("ArrowRight");
    await vi.waitFor(() => expect(shown()).toBe(regular(9302)));
    await rest();
    press("ArrowRight");
    await vi.waitFor(() => expect(shown()).toBe(regular(9303)));
    await rest();
    expect(asked(pixiv).slice(5)).toEqual(["/ajax/illust/9302", "/ajax/illust/9303"]);
  });

  it("is waited for, not asked twice, where the owner goes to what is under way", async () => {
    const pixiv = long(4);
    await preview({ pixiv, at: null });
    const answer = window.fetch;
    const waiting: (() => void)[] = [];
    vi.stubGlobal("fetch", async (input: URL, init?: RequestInit) => {
      const given = answer(input, init);
      if (String(input).includes("/9302"))
        await new Promise<void>((go) => waiting.push(go));
      return given;
    });
    hover(9301);
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    press("ArrowRight");
    await rest();
    expect(shown()).not.toBe(regular(9302));
    waiting[0]?.();
    await vi.waitFor(() => expect(shown()).toBe(regular(9302)));
    expect(asked(pixiv).filter((path) => path.endsWith("/9302"))).toHaveLength(1);
  });

  it("is nothing further on while works that are there already are gone past at speed", async () => {
    const pixiv = long(14);
    await preview({ pixiv, at: 9301 });
    // Longer than a key held down takes from one to the next.
    await rest(150);
    press("ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight");
    expect(shown()).toBe(regular(9305));
    // The first one gone to was gone to at leisure: one question more.
    await Promise.resolve();
    expect(asked(pixiv)).toHaveLength(7);
    await rest();
    expect(asked(pixiv)).toHaveLength(10);
  });

  it("is nothing of a work gone past at speed", async () => {
    const { pixiv } = await preview({ values: { preloadRange: 0 } });
    await rest();
    press("ArrowRight", "ArrowRight", "ArrowRight");
    await vi.waitFor(() => expect(shown()).toBe(regular(9104)));
    // The first one gone to is asked at once, as it may be the one wanted.
    expect(asked(pixiv)).not.toContain("/ajax/illust/9103");
    expect(asked(pixiv)).not.toContain("/ajax/illust/9102/pages");
  });
});

describe("the picture", () => {
  const images = () => [
    ...document.querySelectorAll<HTMLImageElement>(".pnx-lb-frame img.pnx-lb-media"),
  ];

  it("is pixiv's smaller one at once, and the original in its place once it has loaded", async () => {
    await preview({ values: { imageQuality: "original" } });
    const made: HTMLImageElement[] = [];
    const create = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const element = create(tag);
      if (element instanceof HTMLImageElement) made.push(element);
      return element;
    });
    const [small] = images() as [HTMLImageElement];
    // Before those loaded ahead of it, which are of a low priority.
    expect(small.fetchPriority).toBe("high");
    fireEvent.load(small);
    expect(small).toHaveClass("pnx-loaded");

    const original = made.find(({ src }) => src.includes("/img-original/"));
    expect(original?.src).toBe("https://i.pximg.net/img-original/img/9101_p0.png");
    expect(images()).toEqual([small]);
    fireEvent.load(original as Element);
    expect(images()).toEqual([small, original]);
  });

  it("is the smaller one alone where that has detail enough for its frame", async () => {
    await preview();
    const create = vi.spyOn(document, "createElement");
    fireEvent.load(images()[0] as Element);
    expect(images()[0]).toHaveClass("pnx-loaded");
    expect(create).not.toHaveBeenCalledWith("img");
  });

  it("does not count as there where the one before it loads late", async () => {
    await preview({ at: 9102 });
    const [before] = images();
    press("ArrowDown");
    await vi.waitFor(() => expect(shown()).toBe(regular(9102, 1)));
    fireEvent.load(before as Element);
    expect(find(".pnx-lb-frame")).not.toHaveClass("pnx-ready");
  });

  it("says where it does not load", async () => {
    await preview();
    fireEvent.error(images()[0] as Element);
    expect(message()).toBe("The file failed to load.");
  });

  it("is a ugoira's still where its animation cannot be played, and says why", async () => {
    await preview({ at: WINDMILL.id });
    // The stand-in of a unit test has no picture server.
    await vi.waitFor(() =>
      expect(message()).toBe(
        "The animation can’t be played: its file could not be loaded. Open the artwork to view it.",
      ),
    );
    expect(images()).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /Pause|Play/ })).toBeNull();
  });

  it("lets go of a ugoira's file once the preview is closed", async () => {
    await preview({ at: null });
    const answer = window.fetch;
    const loading: (AbortSignal | null | undefined)[] = [];
    vi.stubGlobal("fetch", (input: string, init?: RequestInit) => {
      if (!String(input).includes("/img-zip-ugoira/")) return answer(input, init);
      loading.push(init?.signal);
      return new Promise(() => undefined);
    });
    hover(WINDMILL.id);
    await vi.waitFor(() => expect(loading).toHaveLength(1));
    expect(loading[0]?.aborted).toBe(false);
    press("Escape");
    expect(loading[0]?.aborted).toBe(true);
  });
});

describe("the heart", () => {
  it("bookmarks with F at once, by pixiv's own heart, and takes it back", async () => {
    const { pixiv } = await preview();
    const heart = button("Bookmark");
    expect(heart).toHaveTextContent((5359).toLocaleString());
    expect(heart).toHaveAttribute("aria-pressed", "false");

    press("f");
    expect(heart).toHaveAttribute("aria-pressed", "true");
    expect(heart).toHaveTextContent((5360).toLocaleString());
    await vi.waitFor(() =>
      expect(pixiv.done).toEqual([{ action: "bookmark", id: 9101 }]),
    );
    // pixiv's own heart in the list says so as well.
    await vi.waitFor(() => expect(heartOf(link(9101), "9101")?.full).toBe(true));
    await rest();

    press("f");
    await vi.waitFor(() =>
      expect(pixiv.done.at(-1)).toEqual({ action: "unbookmark", id: 9101 }),
    );
    expect(heart).toHaveAttribute("aria-pressed", "false");
    await vi.waitFor(() => expect(heartOf(link(9101), "9101")?.full).toBe(false));
  });

  it("leaves pixiv's own heart alone where that does not say what pixiv says", async () => {
    const { pixiv } = await preview({ at: null });
    // Bookmarked elsewhere since the list was drawn: a click on its heart would bookmark it anew.
    pixiv.bookmarks.set(9101, "77");
    hover(9101);
    await vi.waitFor(() => expect(shown()).toBe(regular(9101)));
    expect(button("Bookmark")).toHaveAttribute("aria-pressed", "true");

    press("f");
    await vi.waitFor(() =>
      expect(pixiv.done).toEqual([{ action: "unbookmark", id: 9101 }]),
    );
    expect(heartOf(link(9101), "9101")?.full).toBe(false);
  });

  it("does not turn on and on with F held down", async () => {
    await preview();
    press("f");
    fireEvent.keyDown(document.body, { key: "f", repeat: true });
    expect(button("Bookmark")).toHaveAttribute("aria-pressed", "true");
  });

  it("is taken back with words where pixiv does not take it", async () => {
    await preview({ pixiv: standInPixiv({ ignore: ["bookmark"] }) });
    press("f");
    await vi.waitFor(() =>
      expect(toasts()).toEqual(["Not bookmarked: pixiv did not answer in time."]),
    );
    expect(fellShort()).toEqual([true]);
    expect(button("Bookmark")).toHaveAttribute("aria-pressed", "false");
  });

  it("is not there signed out, and F does nothing", async () => {
    const { pixiv } = await preview({ signedIn: false });
    expect(screen.queryByRole("button", { name: "Bookmark" })).toBeNull();
    press("f");
    await rest();
    expect(pixiv.done).toEqual([]);
    expect(toasts()).toEqual([]);
  });
});

describe("the share button", () => {
  const share = () => find(".pnx-lb-share") as HTMLButtonElement;

  it("copies the link in the click, bookmarks, and asks no follow of an artist followed", async () => {
    const { pixiv, copy, follow } = await preview();
    expect(share()).toHaveAccessibleName(
      `Copy the link, bookmark and follow ${HILLS.userName} (E)`,
    );

    fireEvent.click(share());
    expect(copy).toHaveBeenCalledExactlyOnceWith("https://www.pixiv.net/artworks/9101");
    await vi.waitFor(() =>
      expect(toasts()).toEqual([
        `Copied the link and bookmarked. You follow ${HILLS.userName} already.`,
      ]),
    );
    // What was so already is no failure.
    expect(fellShort()).toEqual([false]);
    expect(follow).not.toHaveBeenCalled();
    expect(pixiv.done).toEqual([{ action: "bookmark", id: 9101 }]);
    expect(share()).toHaveAttribute("aria-pressed", "true");
  });

  it("copies the link of the image shown, says which, and bookmarks the work", async () => {
    const { pixiv, copy, kept } = await preview({
      at: 9102,
      pixiv: standInPixiv({ following: [HARBOUR.userId] }),
    });
    kept.linkHost = "www.phixiv.net";
    press("s", "s", "s");

    fireEvent.click(share());
    expect(copy).toHaveBeenCalledExactlyOnceWith(
      "https://www.phixiv.net/artworks/9102/4",
    );
    // What is shown meanwhile changes nothing of it.
    press("w");
    await vi.waitFor(() =>
      expect(toasts()).toEqual([
        `Copied the link to image 4, and bookmarked. You follow ${HARBOUR.userName} already.`,
      ]),
    );
    expect(pixiv.done).toEqual([{ action: "bookmark", id: 9102 }]);
  });

  it("shares once where it is clicked twice", async () => {
    const { copy } = await preview();
    fireEvent.click(share());
    fireEvent.click(share());
    await vi.waitFor(() => expect(share()).not.toHaveAttribute("aria-busy"));
    expect(copy).toHaveBeenCalledOnce();
    expect(toasts()).toHaveLength(1);
  });

  it("shares with E as with a click, once for a key held down, and takes it back with the next", async () => {
    const { pixiv, copy } = await preview();
    const held = () => fireEvent.keyDown(document.body, { key: "e", repeat: true });

    press("e");
    // In the key press itself, before anything is awaited.
    expect(copy).toHaveBeenCalledExactlyOnceWith("https://www.pixiv.net/artworks/9101");
    held();
    await vi.waitFor(() => expect(share()).not.toHaveAttribute("aria-busy"));
    expect(share()).toHaveAttribute("aria-pressed", "true");
    // Still down once the share is through: it is not taken back.
    held();
    expect(share()).not.toHaveAttribute("aria-busy");
    expect(pixiv.done).toEqual([{ action: "bookmark", id: 9101 }]);

    press("e");
    await vi.waitFor(() => expect(share()).toHaveAttribute("aria-pressed", "false"));
    await vi.waitFor(() => expect(share()).not.toHaveAttribute("aria-busy"));
    expect(copy).toHaveBeenCalledOnce();
  });

  it("takes the bookmark back where it is pressed, and copies nothing", async () => {
    const pixiv = standInPixiv({ bookmarked: [9101] });
    const { copy } = await preview({ pixiv });
    expect(share()).toHaveAccessibleName("Take back the bookmark (E)");

    fireEvent.click(share());
    expect(toasts()).toEqual(["Taking back the bookmark…"]);
    await vi.waitFor(() => expect(toasts()).toEqual(["Took back the bookmark."]));
    expect(fellShort()).toEqual([false]);
    expect(copy).not.toHaveBeenCalled();
    expect(share()).toHaveAttribute("aria-pressed", "false");
  });

  it("says that it bookmarks, and in a look of its own that pixiv did not take it", async () => {
    await preview({ pixiv: standInPixiv({ ignore: ["bookmark"] }) });
    fireEvent.click(share());
    await vi.waitFor(() => expect(toasts()).toEqual(["Copied the link. Bookmarking…"]));
    expect(fellShort()).toEqual([false]);
    await vi.waitFor(() => expect(fellShort()).toEqual([true]));
    expect(toasts()[0]).toContain("Not bookmarked: pixiv did not answer in time.");
  });

  it("says in that look too that the bookmark was not taken back", async () => {
    await preview({
      pixiv: standInPixiv({ bookmarked: [9101], ignore: ["bookmark"] }),
    });
    fireEvent.click(share());
    await vi.waitFor(() => expect(fellShort()).toEqual([true]));
    expect(toasts()).toEqual([
      "The bookmark was not taken back: pixiv did not answer in time.",
    ]);
    expect(share()).toHaveAttribute("aria-pressed", "true");
  });

  it("has the background script follow an artist not followed, saying each step, while the owner goes on", async () => {
    const { follow } = await preview({ at: 9102 });
    let end: (came: "done") => void = () => undefined;
    follow.mockImplementation((_, onStep) => {
      onStep("waiting");
      return new Promise((resolve) => {
        end = resolve;
      });
    });

    fireEvent.click(share());
    await vi.waitFor(() =>
      expect(toasts()).toEqual(["Waiting for the share before it…"]),
    );
    expect(follow).toHaveBeenCalledExactlyOnceWith("9102", expect.any(Function));
    press("ArrowRight");
    expect(share()).not.toHaveAttribute("aria-busy");
    end("done");

    await vi.waitFor(() =>
      expect(toasts()).toEqual([
        `Copied the link, bookmarked and followed ${HARBOUR.userName}.`,
      ]),
    );
  });

  it("says in a look of its own that the artist was not followed", async () => {
    const { follow } = await preview({ at: 9102 });
    follow.mockResolvedValue("slow");

    fireEvent.click(share());

    await vi.waitFor(() =>
      expect(toasts()).toEqual([
        `Copied the link and bookmarked. ${HARBOUR.userName} not followed: pixiv did not answer in time.`,
      ]),
    );
    expect(fellShort()).toEqual([true]);
  });

  it("follows nobody where the settings say so, or where the work is the owner's", async () => {
    const own = { ...HILLS, userId: "70000099" };
    const { follow, kept } = await preview({
      pixiv: standInPixiv({ feed: [[own, HARBOUR]] }),
    });
    fireEvent.click(share());
    await vi.waitFor(() =>
      expect(toasts()).toEqual(["Copied the link and bookmarked."]),
    );

    kept.follow = false;
    press("ArrowRight");
    await vi.waitFor(() => expect(shown()).toBe(regular(9102)));
    expect(share()).toHaveAccessibleName("Copy the link and bookmark (E)");
    fireEvent.click(share());
    await vi.waitFor(() => expect(toasts()).toHaveLength(2));
    expect(follow).not.toHaveBeenCalled();
  });

  it("says that nobody was followed where pixiv does not give the work whole", async () => {
    const pixiv = standInPixiv();
    const answer = pixiv.answer;
    pixiv.answer = (...request) => {
      const given = answer(...request);
      return { ...given, body: given.body.replace('"id":"9101"', '"id":""') };
    };
    const { lightbox, follow } = await preview({ pixiv, at: null });
    lightbox.open(link(9101));
    await vi.waitFor(() => expect(message()).toBe("Couldn’t load this artwork."));

    fireEvent.click(share());
    await vi.waitFor(() =>
      expect(toasts()).toEqual([
        "Copied the link and bookmarked. The artist not followed: pixiv did not say whose artwork it is.",
      ]),
    );
    expect(follow).not.toHaveBeenCalled();
  });

  it("does nothing else where the link could not be copied", async () => {
    const { pixiv, copy } = await preview();
    copy.mockRejectedValue(new Error("no clipboard"));
    fireEvent.click(share());
    await vi.waitFor(() =>
      expect(toasts()).toEqual([
        "The link could not be copied, so nothing else was done.",
      ]),
    );
    expect(fellShort()).toEqual([true]);
    expect(pixiv.done).toEqual([]);
  });

  it("copies the link alone signed out, and says why", async () => {
    const { copy } = await preview({ signedIn: false });
    fireEvent.click(share());
    await vi.waitFor(() =>
      expect(toasts()).toEqual([
        "Copied the link. pixiv is signed out, so nothing else was done: sign in to bookmark and follow.",
      ]),
    );
    expect(fellShort()).toEqual([true]);
    expect(copy).toHaveBeenCalledOnce();
  });
});

describe("the gear", () => {
  /** A click as the browser makes one of the owner's, which a script's is not. */
  const ownClick = (on: Element) => {
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    Object.defineProperty(click, "isTrusted", { value: true });
    on.dispatchEvent(click);
  };

  it("is the last of the bar, after the share, and opens the preview's settings", async () => {
    const { openSettings, lightbox } = await preview();
    const gear = button("Preview settings");
    expect(gear).toHaveAttribute("title", "Preview settings");
    expect(gear.previousElementSibling).toBe(find(".pnx-lb-share"));
    expect(
      within(dialog())
        .getAllByRole("button")
        .filter((each) => each.closest(".pnx-lb-bar"))
        .at(-1),
    ).toBe(gear);

    ownClick(gear);

    expect(openSettings).toHaveBeenCalledExactlyOnceWith();
    // The preview stays: what is changed there counts here at once.
    expect(lightbox.isOpen).toBe(true);
  });

  it("does nothing for a click that a script of the page makes", async () => {
    const { openSettings } = await preview();

    button("Preview settings").click();

    expect(openSettings).not.toHaveBeenCalled();
  });

  it("says where the options could not be opened", async () => {
    const { openSettings } = await preview();
    openSettings.mockRejectedValue(new Error("Extension context invalidated."));

    ownClick(button("Preview settings"));

    await vi.waitFor(() =>
      expect(toasts()).toEqual(["The extension's options could not be opened."]),
    );
    expect(fellShort()).toEqual([true]);
  });
});

describe("from page to page", () => {
  it("has pixiv go to the next page at the last work, and goes on there", async () => {
    await preview({ at: 9104 });
    expect(button("Next page (→)")).toBeVisible();
    press("ArrowRight");
    expect(message()).toBe("Loading the next page…");
    // What is pressed meanwhile goes nowhere.
    press("ArrowLeft", "ArrowDown");
    expect(message()).toBe("Loading the next page…");

    await vi.waitFor(() => expect(shown()).toBe(regular(9201)));
    expect(bar().slice(0, 2)).toEqual(["1 / 2", "Page 2"]);
    expect(message()).toBe("");
  });

  it.each([
    ["←", "first", "ArrowLeft", regular(9102)],
    ["↑", "last", "ArrowUp", regular(9102, 4)],
  ])(
    "goes back with %s to the previous page's last work, at its %s image",
    async (_, __, key, file) => {
      await preview({
        pixiv: standInPixiv({ feed: [[HILLS, HARBOUR], PIXIV_FEED[1] ?? []] }),
        path: `${PIXIV_FEED_PATH}?p=2`,
        at: 9201,
      });
      press(key);
      await vi.waitFor(() => expect(shown()).toBe(file));
    },
  );

  it("says where pixiv shows no next page in time, and stays usable", async () => {
    await preview({ at: 9104, behaviour: { pageAfter: null } });
    press("ArrowRight");
    await vi.waitFor(() =>
      expect(message()).toBe("pixiv did not show the next page in time."),
    );
    press("ArrowLeft");
    await vi.waitFor(() => expect(shown()).toBe(regular(9103)));
  });

  it("stays on the page where that is turned off", async () => {
    await preview({ at: 9104, values: { crossPage: false } });
    expect(screen.queryByRole("button", { name: /^Next/ })).toBeNull();
    press("ArrowRight", "ArrowDown");
    expect(shown()).toBe(regular(9104));
    expect(document.location.search).toBe("");
  });

  it("closes where pixiv goes to another page by itself, as with the browser's Back", async () => {
    const { lightbox } = await preview({ path: `${PIXIV_FEED_PATH}?p=2`, at: 9201 });
    window.happyDOM.setURL(`https://www.pixiv.net${PIXIV_FEED_PATH}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(lightbox.isOpen).toBe(false);

    lightbox.open(link(9201));
    window.happyDOM.setURL("https://www.pixiv.net/en/artworks/9201");
    document.querySelector("main")?.replaceChildren();
    await vi.waitFor(() => expect(lightbox.isOpen).toBe(false));
  });

  it("closes on the browser's Back while the next page is under way", async () => {
    const { lightbox } = await preview({ at: 9104, behaviour: { pageAfter: null } });
    press("ArrowRight");
    window.happyDOM.setURL(`https://www.pixiv.net${PIXIV_FEED_PATH}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(lightbox.isOpen).toBe(false);
  });
});
