import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { postsPage, showDanbooru } from "../../../../test/danbooru";
import { type DanbooruApi, danbooruApi } from "../../../../test/danbooru-api";
import { type Asked, stubDanbooru } from "../../../../test/danbooru-fetch";
import * as settings from "../../settings";
import { start } from "../main";
import { ARTIST_FIELDS } from "./artist";

let stop: AbortController;

beforeEach(() => {
  stop = new AbortController();
  sessionStorage.clear();
});

afterEach(() => {
  stop.abort();
  vi.useRealTimers();
});

/** The preview open on post 1001, whose artist is `made_up_artist`, with `change` made to the site first. */
async function preview({
  change,
  refuse,
}: {
  change?: (api: DanbooruApi) => void;
  refuse?: (asked: Asked) => boolean;
} = {}) {
  showDanbooru(postsPage({ tags: "red_scarf" }));
  const api = danbooruApi();
  change?.(api);
  const { asked } = stubDanbooru({
    api,
    refuse: refuse && { match: refuse, status: 500, message: "Out of order" },
  });
  const { lightbox } = await start({ signal: stop.signal });
  lightbox.open(document.querySelector("#post_1001") as HTMLElement);
  await screen.findByRole("link", { name: "made up artist" });
  return {
    api,
    lightbox,
    /** What was asked about artists: the names of each request. */
    artistsAsked: () =>
      asked
        .filter(({ url }) => url.pathname === "/artists.json")
        .map(({ url }) => url.searchParams.get("search[name_comma]")),
    asked,
  };
}

const artistOf = (api: DanbooruApi, id: number, names: string) => {
  const post = api.posts.get(id);
  if (post) post.tag_string_artist = names;
};

const press = (key: string) => fireEvent.keyDown(document.body, { key });
const card = () => screen.queryByRole("group", { name: "Artist" });
const openCard = () => screen.getByRole("group", { name: "Artist" });

/** The name in the preview's bar. */
const nameInBar = (name: string) =>
  within(
    document.querySelector<HTMLElement>(".dbx-lb-artists") as HTMLElement,
  ).getByRole("link", { name });
const mouse = { pointerType: "mouse", bubbles: true };
const rest = (name: string) =>
  nameInBar(name).dispatchEvent(new PointerEvent("pointermove", mouse));
const leave = (name: string) =>
  nameInBar(name).dispatchEvent(new PointerEvent("pointerleave", mouse));

/** The names the card is headed with. */
const headings = () =>
  within(openCard())
    .getAllByRole("heading", { level: 3 })
    .map((heading) => heading.textContent);

describe("the card of the artist", () => {
  it("shows with C the names, the pages and the number of posts", async () => {
    const { asked } = await preview();

    press("c");
    expect(openCard()).toHaveTextContent("Asking Danbooru");
    const posts = await within(openCard()).findByRole("link", {
      name: "All 1,445 posts",
    });

    expect(posts).toHaveAttribute("href", "/posts?tags=made_up_artist");
    expect(headings()).toEqual(["made up artist"]);
    expect(openCard()).toHaveTextContent("also Painter Made-up, mua art");
    const rows = within(openCard())
      .getAllByRole("listitem")
      .map((row) => [...row.children].map((part) => part.textContent));
    expect(rows).toEqual([
      ["Twitter", "@made_up_artist"],
      ["pixiv", "mua-art"],
      ["Fanbox", "mua-art"],
      ["painter.example", "gallery"],
      ["Twitter", "@mua_old: closed"],
      ["old-pictures.example", "mua: closed"],
    ]);
    const twitter = within(openCard()).getByRole("link", { name: "@made_up_artist" });
    expect(twitter).toHaveAttribute("target", "_blank");
    expect(twitter).toHaveAttribute("rel", "noopener noreferrer");
    // What is closed is no link.
    expect(within(openCard()).queryByRole("link", { name: /closed/ })).toBeNull();
    const request = asked.find(({ url }) => url.pathname === "/artists.json");
    expect(request?.url.searchParams.get("only")).toBe(ARTIST_FIELDS);
  });

  it("asks nothing before a card is opened, and for an artist once", async () => {
    const { artistsAsked } = await preview();
    expect(artistsAsked()).toEqual([]);

    press("c");
    await within(openCard()).findByText(/^also/);
    press("c");
    expect(card()).toBeNull();
    press("c");

    expect(openCard()).toHaveTextContent("also Painter Made-up, mua art");
    expect(artistsAsked()).toEqual(["made_up_artist"]);
  });

  it("is of every artist of the post with C, one without an entry among them", async () => {
    const { artistsAsked } = await preview({
      change: (api) => artistOf(api, 1001, "made_up_artist made_up_guest"),
    });

    press("c");
    await within(openCard()).findByText("Danbooru has no entry of this artist.");

    expect(headings()).toEqual(["made up artist", "made up guest"]);
    expect(artistsAsked()).toEqual(["made_up_artist,made_up_guest"]);
    const guest = openCard().querySelectorAll("section")[1] as HTMLElement;
    expect(within(guest).getByRole("link", { name: "All posts" })).toHaveAttribute(
      "href",
      "/posts?tags=made_up_guest",
    );
    expect(
      within(guest).getByRole("button", { name: "Save this search" }),
    ).toBeVisible();
  });

  it("is of the one the pointer rests on, until it leaves, and pinned of all", async () => {
    await preview({
      change: (api) => artistOf(api, 1001, "made_up_artist made_up_painter"),
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    rest("made up painter");
    expect(headings()).toEqual(["made up painter"]);
    rest("made up artist");
    expect(headings()).toEqual(["made up artist"]);
    leave("made up artist");
    vi.advanceTimersByTime(1000);
    expect(card()).toBeNull();

    rest("made up painter");
    press("c");
    expect(headings()).toEqual(["made up artist", "made up painter"]);
    leave("made up painter");
    vi.advanceTimersByTime(1000);
    expect(openCard()).toBeVisible();
    press("c");
    expect(card()).toBeNull();
    // Closed there, it does not come back as the pointer stirs on the name.
    rest("made up artist");
    rest("made up painter");
    leave("made up painter");
    vi.advanceTimersByTime(1000);
    expect(card()).toBeNull();
  });

  it("closes where the pointer opened it as another post comes, and turns to it where it is pinned", async () => {
    await preview({ change: (api) => artistOf(api, 1002, "made_up_painter") });
    rest("made up artist");
    expect(openCard()).toBeVisible();

    press("d");
    expect(card()).toBeNull();
    await vi.waitFor(() => expect(nameInBar("made up painter")).toBeVisible());

    press("c");
    expect(headings()).toEqual(["made up painter"]);
    press("a");
    await vi.waitFor(() => expect(headings()).toEqual(["made up artist"]));
  });

  it("is never open with the tags, and closes with Escape before the preview", async () => {
    const { lightbox } = await preview();
    const tags = document.querySelector<HTMLElement>(".dbx-lb-tags");

    press("t");
    press("c");
    expect(tags).not.toBeVisible();
    expect(openCard()).toBeVisible();
    press("t");
    expect(card()).toBeNull();
    expect(tags).toBeVisible();

    press("c");
    press("Escape");
    expect(card()).toBeNull();
    expect(lightbox.isOpen).toBe(true);
    press("Escape");
    expect(lightbox.isOpen).toBe(false);
  });

  it("says that the answer failed, and asks again the next time", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let broken = true;
    const { artistsAsked } = await preview({
      refuse: ({ url }) => broken && url.pathname === "/artists.json",
    });

    press("c");
    await within(openCard()).findByText(/Danbooru did not say/);
    broken = false;
    press("c");
    press("c");

    await within(openCard()).findByText(/^also/);
    expect(artistsAsked()).toEqual(["made_up_artist", "made_up_artist"]);
  });

  it("says that an artist is banned, or their entry deleted", async () => {
    await preview({
      change: (api) => {
        const artist = api.artists.get("made_up_artist");
        if (artist)
          api.artists.set(artist.name, {
            ...artist,
            is_banned: true,
            is_deleted: true,
            urls: [],
          });
      },
    });

    press("c");

    await within(openCard()).findByText("This artist is banned on Danbooru.");
    expect(openCard()).toHaveTextContent("Danbooru has deleted its entry");
    expect(openCard()).toHaveTextContent("Danbooru knows no page of theirs.");
  });
});

describe("saving the artist's search from the card", () => {
  it("opens the dialog with the artist as the query, whose keys are its own, and then says it is saved", async () => {
    const { lightbox } = await preview();
    press("c");
    fireEvent.click(
      within(openCard()).getByRole("button", { name: "Save this search" }),
    );

    const dialog = screen.getByRole("dialog", { name: "" });
    expect(within(dialog).getByLabelText("Query")).toHaveValue("made_up_artist");
    const name = within(dialog).getByLabelText(/^Name/);
    // A letter of the preview's keys, typed into the name.
    expect(fireEvent.keyDown(name, { key: "d" })).toBe(true);
    expect(fireEvent.keyDown(name, { key: "Escape" })).toBe(true);
    expect(lightbox.isOpen).toBe(true);
    expect(screen.getByText("1 / 3")).toBeVisible();
    fireEvent.input(name, { target: { value: "My painter" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await within(openCard()).findByText("Saved as “My painter”");
    expect(await settings.get("savedSearches")).toEqual([
      { name: "My painter", query: "made_up_artist" },
    ]);
  });

  it("says so where a saved search is that already", async () => {
    await settings.set("savedSearches", [{ name: "", query: " made_up_artist " }]);
    await preview();

    press("c");

    expect(openCard()).toHaveTextContent("Saved already");
    expect(
      within(openCard()).queryByRole("button", { name: "Save this search" }),
    ).toBeNull();
  });
});
