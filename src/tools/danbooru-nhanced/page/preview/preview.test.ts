import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type DanbooruUser,
  DANBOORU_USER,
  postsPage,
  showDanbooru,
} from "../../../../test/danbooru";
import { danbooruApi } from "../../../../test/danbooru-api";
import { stubDanbooru } from "../../../../test/danbooru-fetch";
import * as settings from "../../settings";
import type { Settings } from "../../settings";
import { start } from "../main";
import { PAGE_TURN_KEY } from "./pages";
import { POST_FIELDS } from "./post";

let stop: AbortController;

beforeEach(() => {
  stop = new AbortController();
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(() => {
  stop.abort();
  vi.useRealTimers();
  history.replaceState(null, "", "/");
});

/**
 * Danbooru's posts page with the tool started in it, at `page` of a search,
 * answered by the stand-in's API, with `values` kept as the settings first.
 */
async function danbooru({
  page = 1,
  user = DANBOORU_USER,
  values = {},
  refuse,
}: {
  page?: number;
  user?: DanbooruUser;
  values?: Partial<Settings>;
  refuse?: NonNullable<Parameters<typeof stubDanbooru>[0]>["refuse"];
} = {}) {
  await settings.setSome({ hoverDelay: 0, ...values });
  history.replaceState(null, "", `/posts?page=${page}&tags=red_scarf`);
  showDanbooru(
    postsPage({ tags: "red_scarf", page, user, csrfToken: "the page's token" }),
  );
  const site = stubDanbooru({ api: danbooruApi({ user }), refuse });
  const navigate = vi.fn<(url: string) => void>();
  const { lightbox } = await start({ navigate, signal: stop.signal });
  return { ...site, navigate, lightbox };
}

const link = (id: number) =>
  document.querySelector<HTMLElement>(`#post_${id} a.post-preview-link`) as HTMLElement;

const hover = (id: number) =>
  link(id).dispatchEvent(
    new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }),
  );

const leave = (id: number) =>
  link(id).dispatchEvent(
    new PointerEvent("pointerout", {
      bubbles: true,
      pointerType: "mouse",
      relatedTarget: document.body,
    }),
  );

const press = (key: string) => fireEvent.keyDown(document.body, { key });

/** The picture or video the preview shows. */
const shown = () =>
  document.querySelector<HTMLImageElement & HTMLVideoElement>(".dbx-lb-media");

const shownPost = () => shown()?.dataset.postId;

const button = (name: string | RegExp) => screen.getByRole("button", { name });

const modeBox = () => document.querySelector('#mode-box select[name="mode"]');

/** What was asked, as "METHOD path?query", decoded. */
const said = (asked: { method: string; url: URL }[]) =>
  asked.map(
    ({ method, url }) =>
      `${method} ${url.pathname}${decodeURIComponent(url.search.replace(/\+/g, " "))}`,
  );

describe("opening the preview", () => {
  it("waits the hover delay on a thumbnail, reading the page's posts meanwhile", async () => {
    const { asked, lightbox } = await danbooru({ values: { hoverDelay: 400 } });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    hover(1002);
    await vi.advanceTimersByTimeAsync(399);
    expect(lightbox.isOpen).toBe(false);
    // The one shown first, then those nearest it.
    expect(said(asked)).toContain(
      `GET /posts.json?tags=id:1002,1001,1003&limit=3&only=${POST_FIELDS}`,
    );
    await vi.advanceTimersByTimeAsync(1);
    expect(lightbox.isOpen).toBe(true);
    vi.useRealTimers();

    await vi.waitFor(() => expect(shownPost()).toBe("1002"));
    expect(screen.getByRole("dialog", { name: "Post preview" })).toHaveClass(
      "dbx-open",
    );
    expect(document.documentElement).toHaveClass("dbx-lb-open");
  });

  it("does not open where the pointer left the thumbnail first", async () => {
    const { lightbox } = await danbooru({ values: { hoverDelay: 400 } });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    hover(1001);
    vi.advanceTimersByTime(300);
    leave(1001);
    vi.advanceTimersByTime(1000);

    expect(lightbox.isOpen).toBe(false);
  });

  it("stops a hover under way where hovering is switched off, in the bar or elsewhere", async () => {
    const { lightbox } = await danbooru({ values: { hoverDelay: 400 } });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    hover(1001);
    fireEvent.click(button("Preview"));
    vi.advanceTimersByTime(1000);
    expect(lightbox.isOpen).toBe(false);
    expect(await settings.get("hoverPreview")).toBe(false);

    fireEvent.click(button("Preview off"));
    hover(1002);
    vi.advanceTimersByTime(200);
    // Switched off on the options page, or in another tab.
    await settings.set("hoverPreview", false);
    expect(screen.getByRole("button", { name: "Preview off" })).toBeVisible();
    vi.advanceTimersByTime(1000);
    expect(lightbox.isOpen).toBe(false);
  });

  it("shows the sample, or the original where the settings say so", async () => {
    await danbooru();
    hover(1001);
    await vi.waitFor(() => expect(shownPost()).toBe("1001"));
    expect(shown()?.src).toBe("https://cdn.donmai.us/sample/10/01/sample-post1001.png");
    press("Escape");

    await settings.set("imageQuality", "original");
    leave(1001);
    hover(1002);
    await vi.waitFor(() => expect(shownPost()).toBe("1002"));
    expect(shown()?.src).toBe("https://cdn.donmai.us/original/10/02/post1002.png");
  });
});

describe("the preview open", () => {
  async function openAt(id: number, options: Parameters<typeof danbooru>[0] = {}) {
    const opened = await danbooru(options);
    hover(id);
    await vi.waitFor(() => expect(shownPost()).toBe(String(id)));
    return opened;
  }

  it("goes from post to post with the arrows, and closes with Esc and ↓", async () => {
    const { lightbox } = await openAt(1001);

    press("ArrowRight");
    await vi.waitFor(() => expect(shownPost()).toBe("1002"));
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    press("ArrowLeft");
    await vi.waitFor(() => expect(shownPost()).toBe("1001"));
    press("Escape");
    expect(lightbox.isOpen).toBe(false);

    leave(1001);
    hover(1002);
    await vi.waitFor(() => expect(lightbox.isOpen).toBe(true));
    press("ArrowDown");
    expect(lightbox.isOpen).toBe(false);
  });

  it("keeps every key from the site's own shortcuts while it is open", async () => {
    const heard = vi.fn();
    document.addEventListener("keydown", heard);
    const { lightbox } = await openAt(1001);

    press("q");
    press("ArrowRight");
    expect(heard).not.toHaveBeenCalled();

    press("Escape");
    expect(lightbox.isOpen).toBe(false);
    press("q");
    expect(heard).toHaveBeenCalledTimes(1);
    document.removeEventListener("keydown", heard);
  });

  it("does not open again at once for the thumbnail under the pointer as it closes", async () => {
    const { lightbox } = await openAt(1001);
    vi.spyOn(document, "elementFromPoint").mockReturnValue(link(1001));

    press("Escape");
    hover(1001);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(lightbox.isOpen).toBe(false);

    leave(1001);
    hover(1001);
    await vi.waitFor(() => expect(lightbox.isOpen).toBe(true));
  });

  it("shows the tags by category with T, and Esc closes them before the preview", async () => {
    const { lightbox } = await openAt(1001);
    const panel = document.querySelector<HTMLElement>(".dbx-lb-tags");

    press("t");
    expect(panel).toBeVisible();
    expect(button(/^Tags/)).toHaveAttribute("aria-expanded", "true");
    const headings = [...(panel?.querySelectorAll(".dbx-lb-tag-heading") ?? [])];
    expect(headings.map((heading) => heading.textContent)).toEqual([
      "Artist",
      "Copyright",
      "Character",
      "General",
      "Meta",
    ]);
    expect(screen.getByRole("link", { name: "made up girl" })).toHaveAttribute(
      "href",
      "/posts?tags=made_up_girl",
    );

    press("Escape");
    expect(panel).not.toBeVisible();
    expect(lightbox.isOpen).toBe(true);
    press("Escape");
    expect(lightbox.isOpen).toBe(false);
  });

  it("links a picture of pixiv's source to its artwork, and copies that", async () => {
    await openAt(1001);
    const writeText = vi.fn(async () => undefined);
    vi.spyOn(navigator, "clipboard", "get").mockReturnValue({
      writeText,
    } as unknown as Clipboard);

    const source = screen.getByRole("link", { name: "pixiv.net" });
    expect(source).toHaveAttribute("href", "https://www.pixiv.net/artworks/9001");
    fireEvent.click(button("Copy source link"));

    expect(writeText).toHaveBeenCalledWith("https://www.pixiv.net/artworks/9001");
    await vi.waitFor(() =>
      expect(button("Copy source link")).toHaveAttribute("title", "Copied"),
    );
  });

  it("favourites with F and votes with W and S, as the signed-in account, with the page's token", async () => {
    const { asked, api } = await openAt(1001);
    asked.length = 0;

    press("f");
    await vi.waitFor(() => expect(api.favorites.has(1001)).toBe(true));
    expect(button("Favorite")).toHaveAttribute("aria-pressed", "true");
    press("w");
    await vi.waitFor(() => expect(api.votes.get(1001)).toBe(1));
    expect(button("Upvote (W)")).toHaveAttribute("aria-pressed", "true");
    press("s");
    await vi.waitFor(() => expect(api.votes.get(1001)).toBe(-1));

    const writes = asked.filter((request) => request.method !== "GET");
    expect(said(writes)).toEqual([
      "POST /favorites.json?post_id=1001",
      "POST /posts/1001/votes.json?score=1",
      "POST /posts/1001/votes.json?score=-1",
    ]);
    expect(writes.every((request) => request.token === "the page's token")).toBe(true);
  });

  it("says what the site said where it refused, and takes the vote back", async () => {
    await openAt(1001, {
      refuse: {
        match: (request) => request.method !== "GET",
        status: 422,
        message: "Can't verify CSRF token authenticity.",
      },
    });

    press("w");

    expect(
      await screen.findByText("Can't verify CSRF token authenticity."),
    ).toBeInTheDocument();
    expect(button("Upvote (W)")).toHaveAttribute("aria-pressed", "false");
  });

  it("neither votes nor favourites where nobody is signed in", async () => {
    const { asked } = await openAt(1001, { user: null });
    asked.length = 0;

    press("f");
    press("w");

    expect(asked.filter((request) => request.method !== "GET")).toEqual([]);
    expect(screen.queryByRole("button", { name: "Favorite" })).toBeNull();
  });
});

describe("a video in the preview", () => {
  async function openVideo(values: Partial<Settings> = {}) {
    const opened = await danbooru({ values });
    hover(1003);
    await vi.waitFor(() => expect(shownPost()).toBe("1003"));
    return { ...opened, video: shown() as HTMLVideoElement };
  }

  it("plays as the settings say: with sound or not, at the volume, looping or not", async () => {
    const { video } = await openVideo({ sound: false, volume: 0.4, loopVideos: false });

    expect(video.tagName).toBe("VIDEO");
    expect(video.src).toBe("https://cdn.donmai.us/original/10/03/post1003.mp4");
    expect(video).toMatchObject({
      muted: true,
      volume: 0.4,
      loop: false,
      controls: true,
    });
    expect(button("Toggle sound")).toHaveTextContent("Muted");
  });

  it("keeps the sound M turns on, which the bar's toggle shows", async () => {
    const { video } = await openVideo({ sound: false, volume: 0.4 });

    press("m");
    expect(video.muted).toBe(false);
    // Firefox tells of it, which happy-dom does not.
    video.dispatchEvent(new Event("volumechange"));

    expect(await settings.get("sound")).toBe(true);
    expect(await settings.get("volume")).toBe(0.4);
    expect(button("Toggle sound")).toHaveTextContent("Sound");
    // The bar's toggle hears of it, as every tab does.
    await vi.waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Sound", pressed: true }),
      ).toBeVisible(),
    );
  });

  it("keeps the setting where the browser would play it only muted", async () => {
    const play = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockImplementation(async function (this: HTMLMediaElement) {
        if (!this.muted) throw new DOMException("Not allowed", "NotAllowedError");
      });
    const { video } = await openVideo({ sound: true });

    await vi.waitFor(() => expect(video.muted).toBe(true));
    video.dispatchEvent(new Event("volumechange"));

    expect(play).toHaveBeenCalledTimes(2);
    expect(await settings.get("sound")).toBe(true);
    expect(button("Toggle sound")).toHaveTextContent("Muted");
  });
});

describe("going on to another page", () => {
  it("loads the next page at the end of this one, and opens there at its first post", async () => {
    const { navigate, lightbox } = await danbooru();
    hover(1003);
    await vi.waitFor(() => expect(shownPost()).toBe("1003"));
    expect(button("Next page (→)")).toBeVisible();

    press("ArrowRight");
    const next = `${location.origin}/posts?page=2&tags=red_scarf`;
    expect(navigate).toHaveBeenCalledWith(next);
    expect(screen.getByText("Loading the next page…")).toBeInTheDocument();
    expect(JSON.parse(sessionStorage.getItem(PAGE_TURN_KEY) ?? "{}")).toMatchObject({
      url: next,
      at: "first",
    });
    // Nothing more while the page loads.
    press("ArrowRight");
    expect(navigate).toHaveBeenCalledTimes(1);
    stop.abort();
    lightbox.close();

    stop = new AbortController();
    const turned = await danbooru({ page: 2 });
    await vi.waitFor(() => expect(shownPost()).toBe("2001"));
    expect(turned.lightbox.isOpen).toBe(true);
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
  });

  it("loads the previous page at the start of this one, and opens there at its last post", async () => {
    const { navigate } = await danbooru({ page: 2 });
    hover(2001);
    await vi.waitFor(() => expect(shownPost()).toBe("2001"));

    press("ArrowLeft");

    expect(navigate).toHaveBeenCalledWith(
      `${location.origin}/posts?page=1&tags=red_scarf`,
    );
    stop.abort();
    stop = new AbortController();
    await danbooru({ page: 1 });
    await vi.waitFor(() => expect(shownPost()).toBe("1003"));
  });

  it("stays on the page where the settings say so", async () => {
    const { navigate } = await danbooru({ values: { crossPage: false } });
    hover(1003);
    await vi.waitFor(() => expect(shownPost()).toBe("1003"));

    expect(screen.queryByRole("button", { name: "Next page (→)" })).toBeNull();
    press("ArrowRight");
    expect(navigate).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(PAGE_TURN_KEY)).toBeNull();
  });
});

describe("the gallery mode", () => {
  it("is a mode of the sidebar's mode box, in which a click on a thumbnail opens the preview", async () => {
    const { lightbox } = await danbooru({ values: { hoverDelay: 0 } });
    const mode = modeBox() as HTMLSelectElement;

    fireEvent.change(mode, { target: { value: "gallery" } });
    await vi.waitFor(async () => expect(await settings.get("galleryMode")).toBe(true));
    expect(localStorage.getItem("mode")).toBe("view");
    expect(document.getElementById("tag-script-field")).toHaveClass("dbx-hidden");

    hover(1002);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(lightbox.isOpen).toBe(false);
    const followed = fireEvent.click(link(1002));
    expect(followed).toBe(false);
    await vi.waitFor(() => expect(shownPost()).toBe("1002"));
  });

  it("is chosen again on the next page where it was left on", async () => {
    await danbooru({ values: { galleryMode: true } });

    expect(modeBox()).toHaveValue("gallery");
  });

  it("is not there where nobody is signed in, who has no mode box", async () => {
    await danbooru({ user: null });

    expect(modeBox()).toBeNull();
  });
});
