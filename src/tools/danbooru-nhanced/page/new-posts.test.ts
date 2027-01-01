import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";
import { POSTS, postsPage, showDanbooru } from "../../../test/danbooru";
import { danbooruApi } from "../../../test/danbooru-api";
import { stubDanbooru } from "../../../test/danbooru-fetch";
import { heldIntersectionObserver } from "../../../test/observers";
import {
  getNewPosts,
  GOOD_FOR,
  type NewPosts,
  setNewPosts,
  watchNewPosts,
} from "../new-posts";
import { userOf } from "../query";
import * as settings from "../settings";
import { start } from "./main";
import { createNewInSearches, firstPage } from "./new-posts";
import { popover } from "./overlays";

const NOW = Date.parse("2027-01-01T12:00:00Z");
/** The highest number on the stand-in's first page. */
const HIGHEST = 1003;

let stop: AbortController;
let sight: ReturnType<typeof heldIntersectionObserver>;

beforeEach(() => {
  stop = new AbortController();
  sessionStorage.clear();
  sight = heldIntersectionObserver();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: NOW });
});

afterEach(() => {
  popover.close();
  stop.abort();
  vi.useRealTimers();
  history.replaceState(null, "", "/");
});

const named = (...queries: string[]) =>
  queries.map((query, at) => ({ name: `Search ${at + 1}`, query }));

/** An opened search's entry, as it was last asked an hour ago. */
const entry = (values: Partial<NewPosts> = {}): NewPosts => ({
  newest: HIGHEST,
  opened: true,
  count: 0,
  at: NOW - 60 * 60 * 1000,
  ...values,
});

/** The stand-in's API without its second page's posts, which are numbered above the first's. */
function site(added: Record<number, string> = {}) {
  const api = danbooruApi();
  for (const id of [2001, 2002, 2003]) api.posts.delete(id);
  const like = POSTS.get(1001);
  if (!like) throw new Error("The stand-in has no post 1001.");
  for (const [id, tags] of Object.entries(added))
    api.posts.set(Number(id), { ...like, id: Number(id), tag_string_general: tags });
  return api;
}

/** Danbooru's page at `path` with the tool started in it. */
async function open(
  path: string,
  {
    api = site(),
    refuse,
    privateWindow = false,
    hidden,
  }: {
    api?: ReturnType<typeof site>;
    refuse?: NonNullable<Parameters<typeof stubDanbooru>[0]>["refuse"];
    privateWindow?: boolean;
    hidden?: number;
  } = {},
) {
  history.replaceState(null, "", path);
  showDanbooru(
    postsPage({
      tags: new URL(location.href).searchParams.get("tags") ?? "",
      hidden,
    }),
  );
  const stubbed = stubDanbooru({ api, refuse });
  await start({ signal: stop.signal, privateWindow });
  await settle();
  return stubbed;
}

/** What was begun is through, without the clock going on. */
const settle = () => vi.advanceTimersByTimeAsync(0);

const pill = () =>
  document.querySelector<HTMLElement>(
    '.dbx-pill[aria-haspopup="menu"]:has(.dbx-new)',
  ) as HTMLElement;
/** The number on the menu's button. */
const onPill = () =>
  pill().querySelector(".dbx-new:not([hidden])")?.textContent ?? null;

const rows = () => screen.getAllByRole("menuitemradio");
/** What stands beside each search of the open menu. */
const beside = () =>
  rows().map((row) => row.querySelector(".dbx-menu-new")?.textContent);
const tips = () => rows().map((row) => row.title.split("\n")[1] ?? null);

/** Open the menu, with its first `inSight` searches in sight. */
async function openMenu(inSight = Number.POSITIVE_INFINITY) {
  fireEvent.click(pill());
  for (const row of rows().slice(0, inSight)) sight.show(row);
  await settle();
}

/** What Danbooru was asked, as "counts red_scarf id:>1003". */
const said = (asked: { url: URL }[]) =>
  asked.map(
    ({ url }) =>
      `${url.pathname === "/counts/posts.json" ? "count" : "newest"} ${url.searchParams.get("tags")}`,
  );

const keptOf = async (query: string) => (await getNewPosts([query])).get(query);

describe("the menu of saved searches", () => {
  it("says what is new in each, asked without its order since its own newest post", async () => {
    await settings.set(
      "savedSearches",
      named("red_scarf", "order:score lighthouse", "two_cats"),
    );
    await setNewPosts("red_scarf", entry());
    await setNewPosts("order:score lighthouse", entry({ newest: 1002 }));
    await setNewPosts("two_cats", entry());
    const { asked } = await open("/posts/1001", {
      api: site({ 3001: "red_scarf", 3002: "red_scarf lighthouse" }),
    });
    expect(asked).toEqual([]);

    await openMenu();

    expect(beside()).toEqual(["2 new", "2 new", "nothing new"]);
    expect(said(asked)).toEqual([
      "count red_scarf id:>1003",
      "count lighthouse id:>1002",
      "count two_cats id:>1003",
    ]);
    expect(await keptOf("red_scarf")).toEqual(entry({ count: 2, at: NOW }));
    expect(onPill()).toBe("2");
    expect(pill()).toHaveAccessibleName(
      "Saved searches: 2 saved searches have new posts",
    );
  });

  it("asks nothing again for ten minutes, whichever tab asked", async () => {
    await settings.set("savedSearches", named("red_scarf", "two_cats"));
    await setNewPosts("red_scarf", entry({ count: 4, at: NOW - GOOD_FOR + 1 }));
    await setNewPosts("two_cats", entry({ count: 7, at: NOW - GOOD_FOR }));
    const { asked } = await open("/posts/1001");
    // Said without asking: what was there when it was last looked at.
    expect(onPill()).toBe("2");

    await openMenu();

    expect(said(asked)).toEqual(["count two_cats id:>1003"]);
    expect(beside()).toEqual(["4 new", "nothing new"]);
    expect(onPill()).toBe("1");
    expect(pill()).toHaveAccessibleName("Saved searches: 1 saved search has new posts");
  });

  it("says nothing of a search while it is asked for", async () => {
    await settings.set("savedSearches", named("red_scarf"));
    await setNewPosts("red_scarf", entry({ count: 4 }));
    await open("/posts/1001");

    fireEvent.click(pill());

    expect(beside()).toEqual([""]);
    expect(tips()).toEqual([null]);
  });

  it("keeps the newest post of a search that was never opened, and says nothing until more came", async () => {
    await settings.set("savedSearches", named("order:score red_scarf"));
    const api = site();
    const { asked } = await open("/posts/1001", { api });
    await openMenu();

    expect(said(asked)).toEqual(["newest red_scarf"]);
    expect(beside()).toEqual([""]);
    expect(tips()).toEqual([
      "Not opened yet: nothing came since it was first looked at.",
    ]);
    expect(onPill()).toBeNull();
    expect(await keptOf("order:score red_scarf")).toEqual(
      entry({ opened: false, at: NOW }),
    );

    popover.close();
    for (const post of site({ 3001: "red_scarf" }).posts.values())
      api.posts.set(post.id, post);
    await vi.advanceTimersByTimeAsync(GOOD_FOR);
    await openMenu();

    expect(said(asked).slice(1)).toEqual(["count red_scarf id:>1003"]);
    expect(beside()).toEqual(["1 new"]);
  });

  it("asks for the searches in sight alone, nearest the top first, and for others as they come into it", async () => {
    await settings.set("savedSearches", named("a", "b", "c", "d"));
    const { asked } = await open("/posts/1001");
    fireEvent.click(pill());
    const [a, b, c, d] = rows() as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    expect(asked).toEqual([]);

    // Told of from the foot up.
    sight.show(c);
    sight.show(b);
    await settle();
    expect(said(asked)).toEqual(["newest b", "newest c"]);

    // Scrolled past, and only its edge in sight.
    sight.show(a, 0.2);
    sight.show(d);
    await settle();
    expect(said(asked)).toEqual(["newest b", "newest c", "newest d"]);
  });

  it("asks one after the other, a few at once and then one a second, until it is closed", async () => {
    const queries = Array.from({ length: 50 }, (_, at) => `tag_${at}`);
    await settings.set("savedSearches", named(...queries));
    const { asked } = await open("/posts/1001");

    await openMenu();
    expect(asked).toHaveLength(5);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(asked).toHaveLength(8);

    fireEvent.keyDown(document.body, { key: "Escape" });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toHaveLength(8);

    // Opened again: it goes on where it was, and has made up for what it asked.
    await openMenu();
    expect(said(asked).slice(8)).toEqual(
      [8, 9, 10, 11, 12].map((at) => `newest tag_${at}`),
    );
  });

  it("goes by what another tab asked just now", async () => {
    await settings.set("savedSearches", named("a", "b", "c", "d", "e", "f"));
    for (const query of ["a", "b", "c", "d", "e"])
      await setNewPosts(query, entry({ at: NOW }));
    const { asked } = await open("/posts/1001");

    await openMenu();
    expect(asked).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(said(asked)).toEqual(["newest f"]);
  });

  it("says that Danbooru gave no number, goes on, and does not ask for it again at once", async () => {
    await settings.set("savedSearches", named("red_scarf", "two_cats"));
    await setNewPosts("red_scarf", entry({ count: 2 }));
    await setNewPosts("two_cats", entry());
    const { asked } = await open("/posts/1001", {
      refuse: {
        match: ({ url }) => !!url.searchParams.get("tags")?.startsWith("red_scarf"),
        status: 500,
        message: "The database timed out running your query.",
      },
    });

    await openMenu();
    expect(beside()).toEqual(["", "nothing new"]);
    expect(tips()).toEqual(["Danbooru gave no number of new posts.", null]);
    expect(onPill()).toBeNull();

    popover.close();
    await openMenu();
    expect(asked).toHaveLength(2);
    // Its newest post is known still.
    expect(await keptOf("red_scarf")).toEqual(entry({ count: null, at: NOW }));
  });

  it("stops where Danbooru is asked too often, and asks no more until it is opened again", async () => {
    await settings.set("savedSearches", named("a", "b"));
    const { asked } = await open("/posts/1001", {
      refuse: { match: () => true, status: 429, message: "User Throttled" },
    });

    await openMenu();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(said(asked)).toEqual(["newest a"]);
    expect(tips()).toEqual([
      "Danbooru asks to wait: open the menu again in a moment.",
      "Danbooru asks to wait: open the menu again in a moment.",
    ]);
    expect(await keptOf("a")).toBeUndefined();

    popover.close();
    await openMenu();
    expect(said(asked)).toEqual(["newest a", "newest a"]);
  });

  it("asks once for a search that is deleted while the menu is open", async () => {
    await settings.set("savedSearches", named("red_scarf"));
    await open("/posts/1001");
    const answers: ((response: Response) => void)[] = [];
    vi.stubGlobal("fetch", () => new Promise((done) => answers.push(done)));
    await openMenu();

    await settings.set("savedSearches", []);
    answers[0]?.(new Response(JSON.stringify([{ id: 1003 }])));
    await settle();

    expect(answers).toHaveLength(1);
    expect(await keptOf("red_scarf")).toBeUndefined();
  });

  it("does not ask for a search it can not ask for, and says so", async () => {
    await settings.set("savedSearches", named("a -id:5", "id:1..50 red_scarf"));
    await setNewPosts("id:1..50 red_scarf", entry());
    const { asked } = await open("/posts/1001");

    await openMenu();

    // The second names no post after its newest: none can come.
    expect(asked).toEqual([]);
    expect(beside()).toEqual(["", "nothing new"]);
    expect(tips()).toEqual(["New posts can't be counted for this search.", null]);
  });
});

describe("opening a saved search", () => {
  it("takes its number away, however it is written in the address", async () => {
    await settings.set("savedSearches", named("red_scarf rating:g", "two_cats"));
    await setNewPosts("rating:g red_scarf", entry({ newest: 900, count: 3 }));
    await setNewPosts("two_cats", entry({ count: 1 }));

    const { asked } = await open("/posts?tags=red_scarf++rating:G&z=5");

    expect(await keptOf("rating:g red_scarf")).toEqual(
      entry({ newest: HIGHEST, at: NOW }),
    );
    expect(onPill()).toBe("1");
    await openMenu(1);
    expect(beside()).toEqual(["nothing new", ""]);
    expect(asked).toEqual([]);
  });

  it.each([
    "/posts?tags=red_scarf&page=2",
    "/posts/1001?q=red_scarf",
    "/posts?tags=two_cats",
  ])("is not seeing %s", async (path) => {
    await settings.set("savedSearches", named("red_scarf"));
    await setNewPosts("red_scarf", entry({ count: 3 }));

    await open(path);

    expect(await keptOf("red_scarf")).toEqual(entry({ count: 3 }));
    expect(onPill()).toBe("1");
  });

  it.each([
    ["does not begin with it", "order:score red_scarf", 0],
    ["hides posts from the account, which are counted", "red_scarf", 1],
  ])("asks for the newest post where the page %s", async (_, query, hidden) => {
    await settings.set("savedSearches", named(query));
    await setNewPosts(query, entry({ count: 3 }));
    const heard: (NewPosts | null)[] = [];
    const unwatch = watchNewPosts((_, kept) => heard.push(kept));

    const { asked } = await open(`/posts?tags=${encodeURIComponent(query)}`, {
      api: site({ 3001: "red_scarf" }),
      hidden,
    });
    unwatch();

    expect(said(asked)).toEqual(["newest red_scarf"]);
    // The number went before Danbooru answered.
    expect(heard).toEqual([
      entry({ newest: null, count: null, at: 0 }),
      entry({ newest: 3001, at: NOW }),
    ]);
    await openMenu();
    expect(beside()).toEqual(["nothing new"]);
  });

  it("takes the number away where its newest post could not be asked for, too", async () => {
    const query = "order:score red_scarf";
    await settings.set("savedSearches", named(query));
    await setNewPosts(query, entry({ count: 3 }));

    await open(`/posts?tags=${encodeURIComponent(query)}`, {
      refuse: { match: () => true, status: 429, message: "User Throttled" },
    });

    expect(onPill()).toBeNull();
    expect(await keptOf(query)).toEqual(entry({ newest: null, count: null, at: 0 }));
  });

  it("counts from where it was last seen, not from an older page brought back", async () => {
    await settings.set("savedSearches", named("red_scarf"));
    await setNewPosts("red_scarf", entry({ newest: 3001 }));

    await open("/posts?tags=red_scarf");

    expect((await keptOf("red_scarf"))?.newest).toBe(3001);
  });

  it("counts for a search that is saved while its first page is shown", async () => {
    await open("/posts?tags=red_scarf");
    expect(await keptOf("red_scarf")).toBeUndefined();

    await settings.set("savedSearches", named("red_scarf"));
    await settle();

    expect(await keptOf("red_scarf")).toEqual(entry({ at: NOW }));
  });

  it("counts on a page of every post, for the search for them all", async () => {
    await settings.set("savedSearches", named("order:id_desc", ""));
    await open("/");

    expect(await keptOf("")).toEqual(entry({ at: NOW }));
    expect(await keptOf("order:id_desc")).toBeUndefined();
  });

  it("takes the number away in every open tab, its menu open or not", async () => {
    await settings.set("savedSearches", named("red_scarf", "two_cats"));
    await setNewPosts("red_scarf", entry({ count: 3, at: NOW }));
    await setNewPosts("two_cats", entry({ count: 1, at: NOW }));
    await open("/posts/1001");
    await openMenu();
    expect(beside()).toEqual(["3 new", "1 new"]);

    await setNewPosts("red_scarf", entry({ at: NOW }));
    await settle();

    expect(beside()).toEqual(["nothing new", "1 new"]);
    expect(onPill()).toBe("1");
  });

  it("is not undone by an answer that another tab waited for meanwhile", async () => {
    await settings.set("savedSearches", named("red_scarf"));
    await setNewPosts("red_scarf", entry({ newest: 900 }));
    await open("/posts/1001");
    let answer: (response: Response) => void = () => undefined;
    vi.stubGlobal("fetch", () => new Promise((done) => (answer = done)));
    await openMenu();

    await setNewPosts("red_scarf", entry({ at: NOW }));
    answer(new Response(JSON.stringify({ counts: { posts: 3 } })));
    await settle();

    expect(beside()).toEqual(["nothing new"]);
    expect(await keptOf("red_scarf")).toEqual(entry({ at: NOW }));
  });

  it("shows in a page that the browser brings back as it was", async () => {
    await setNewPosts("red_scarf", entry({ count: 3 }));
    // A page that is put away hears of no change.
    vi.spyOn(browser.storage.local.onChanged, "addListener").mockReturnValue();
    const changed = vi.fn<() => void>();
    const news = await createNewInSearches({
      user: userOf(document.body),
      kept: { savedSearches: named("red_scarf") },
      privateWindow: false,
      changed,
      signal: stop.signal,
    });
    await setNewPosts("red_scarf", entry());
    await settle();
    expect(news.withNew()).toBe(1);

    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    await settle();

    expect(news.withNew()).toBe(0);
    expect(changed).toHaveBeenCalled();
  });
});

describe("a private window", () => {
  it("writes nothing: it says what is new, and that it was opened in its page alone", async () => {
    await settings.set("savedSearches", named("red_scarf", "two_cats", "lighthouse"));
    await setNewPosts("red_scarf", entry({ count: 3 }));
    await setNewPosts("two_cats", entry());

    const { asked } = await open("/posts?tags=red_scarf", {
      privateWindow: true,
      api: site({ 3001: "two_cats" }),
    });
    await openMenu();

    // No newest post is asked for that could not be kept.
    expect(said(asked)).toEqual(["count two_cats id:>1003"]);
    expect(beside()).toEqual(["nothing new", "1 new", ""]);
    expect(await keptOf("red_scarf")).toEqual(entry({ count: 3 }));
    expect(await keptOf("two_cats")).toEqual(entry());
    expect(await keptOf("lighthouse")).toBeUndefined();
  });
});

describe("a search's first page", () => {
  it("is none where Danbooru shows no posts but an error", () => {
    history.replaceState(null, "", "/posts?tags=red_scarf");
    showDanbooru("<body><div id='page'>The database timed out.</div></body>");

    expect(firstPage(userOf(document.body))).toBeNull();
  });
});
