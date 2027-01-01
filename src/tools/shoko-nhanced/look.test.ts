import { beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";
import { FRESH, HOLD } from "@/server/asked";
import { promised } from "../../test/browser";
import { fakeShoko } from "../../test/fake-shoko";
import { CAT, CAT_2 } from "../../test/shoko";
import { LEFT_ALONE, LISTED } from "./anilist";
import { keepAnswers } from "./answers";
import { ASKED, EPISODES, keepShoko, LIBRARY } from "./library";
import { askAbout, askLibrary, askLibraryNow, look } from "./look";
import { type Page, SAYS_NOTHING } from "./sites";
import { badgeOf } from "./words";

const HOME = "http://shoko.example:8111";
const KEY = "a made up key";

const page = (url: string): Page => ({ ...SAYS_NOTHING, url });
const ANIDB = page(`https://anidb.net/anime/${CAT.anidb}`);
const MAL = page("https://myanimelist.net/anime/80002/Neko_to_Denchi_2");
const EPISODE_3 = page("https://anidb.net/episode/70003");
const ANILIST = page("https://anilist.co/anime/700001/Neko-to-Denchi");
const HSTREAM = page("https://hstream.moe/hentai/neko-to-denchi-1");

const START = 1_800_000_000_000;
const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);

beforeEach(async () => {
  vi.useFakeTimers({ now: START, toFake: ["Date"] });
  vi.spyOn(promised.permissions, "contains").mockResolvedValue(true);
  await keepShoko({ url: HOME, apiKey: KEY });
  return () => vi.useRealTimers();
});

/** What the icon would say of a page, from what is kept. */
const says = async (at: Page) => badgeOf(await look(at))?.text ?? "nothing";

/** The paths Shoko was asked for, without what follows the `?`. */
const paths = (shoko: { arrived: { path: string }[] }) =>
  shoko.arrived.map(({ path }) => path.replace("/api/v3", "").replace(/\?.*/, ""));

describe("Shoko asked for its series", () => {
  it("is what a page is told by from then on", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    expect(await says(ANIDB)).toBe("nothing");

    expect(await askAbout(ANIDB, {})).toBe(true);

    expect(await says(ANIDB)).toBe("2/3");
    expect(await LIBRARY.get()).toMatchObject({ at: START, series: { length: 4 } });
    expect(await ASKED.get()).toEqual({ at: START, failed: null });
  });

  it("is asked again once the answer is old, not before", async () => {
    const shoko = fakeShoko(HOME, { apiKey: KEY });
    await askAbout(ANIDB, {});
    shoko.series = [{ ...CAT, episodes: CAT.episodes.slice(0, 2) }];

    wait(FRESH - 1);
    expect(await askAbout(ANIDB, {})).toBe(false);
    expect(await says(ANIDB)).toBe("2/3");

    wait(1);
    expect(await askAbout(ANIDB, {})).toBe(true);
    expect(await says(ANIDB)).toBe("✓");
    expect(paths(shoko)).toEqual(["/Series", "/Series"]);
  });

  it("is left alone for a while where it did not answer, but for the owner's word", async () => {
    const shoko = fakeShoko(HOME, { apiKey: KEY });
    await askAbout(ANIDB, {});
    shoko.broken = 500;
    wait(FRESH);

    await askAbout(ANIDB, { episodes: true });
    expect((await ASKED.get())?.failed).toBe("Shoko responded with HTTP 500.");
    // What was known stays, and nothing more was asked of it.
    expect(await says(ANIDB)).toBe("2/3");
    expect(paths(shoko)).toEqual(["/Series", "/Series"]);

    wait(HOLD - 1);
    await askAbout(ANIDB, { episodes: true });
    await askAbout(EPISODE_3, {});
    expect(shoko.arrived).toHaveLength(2);

    shoko.broken = null;
    await askAbout(ANIDB, { now: true, episodes: true });
    expect(paths(shoko).slice(2)).toEqual(["/Series", "/Series/11/Episode"]);
    expect((await ASKED.get())?.failed).toBeNull();
  });

  it("is asked nothing without an address, or without Firefox's leave for it", async () => {
    const { requests } = fakeShoko(HOME);
    vi.spyOn(promised.permissions, "contains").mockResolvedValue(false);
    await askAbout(ANILIST, { now: true, episodes: true });
    expect(await askLibrary()).toMatch(/^The extension may not reach/);
    await keepShoko({ url: "" });
    await askAbout(ANILIST, { now: true, episodes: true });
    expect(await askLibrary()).toBe("Give Shoko's address first.");

    // Nor is AniList.
    expect(requests).toEqual([]);
    expect(await ASKED.get()).toBeNull();
  });

  it("is asked nothing for a page about no series", async () => {
    const { requests } = fakeShoko(HOME, { apiKey: KEY });
    expect(await askAbout(page("https://anilist.co/home"), { now: true })).toBe(false);
    expect(requests).toEqual([]);
  });

  it("is asked once for two pages opened at once", async () => {
    const shoko = fakeShoko(HOME, { apiKey: KEY });
    await Promise.all([askAbout(ANIDB, {}), askAbout(MAL, {})]);
    expect(paths(shoko)).toEqual(["/Series"]);
  });

  it("is forgotten at another address, and at none; what the owner answered stays", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    await keepAnswers({ "hstream/neko": { is: CAT.anidb } });
    await askAbout(ANILIST, { episodes: true });
    expect(await EPISODES.get(CAT.id)).not.toBeNull();

    await keepShoko({ url: "http://other.example" });

    expect(await says(ANIDB)).toBe("nothing");
    expect(Object.keys(await browser.storage.local.get(null))).toEqual(
      expect.not.arrayContaining([expect.stringMatching(/library|anilist/)]),
    );
    expect(await EPISODES.get(CAT.id)).toBeNull();
    expect(await browser.storage.local.get("shokoNhanced.answers")).toEqual({
      "shokoNhanced.answers": { "hstream/neko": { is: CAT.anidb } },
    });
  });

  it("keeps nothing of an address that was changed meanwhile", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    const asked = askLibrary();
    await keepShoko({ url: "http://other.example" });
    expect(await asked).toBe("The address was changed meanwhile.");
    expect(await LIBRARY.get()).toBeNull();
    expect(await ASKED.get()).toBeNull();
  });

  it("is asked at once with another key", async () => {
    await keepShoko({ apiKey: "the wrong one" });
    const shoko = fakeShoko(HOME, { apiKey: KEY });
    await askAbout(ANIDB, {});
    expect((await ASKED.get())?.failed).toBe("Shoko refused the API key.");
    await keepShoko({ apiKey: KEY });
    await askAbout(ANIDB, {});
    expect(await says(ANIDB)).toBe("2/3");
    expect(shoko.arrived).toHaveLength(2);
  });

  it("says its version and how many series it has, on the options page", async () => {
    const shoko = fakeShoko(HOME, { apiKey: KEY });
    expect(await askLibraryNow()).toEqual({
      connected: true,
      words: "Connected to Shoko 6.0.1: it has 4 series.",
    });
    shoko.broken = 500;
    expect(await askLibraryNow()).toEqual({
      connected: false,
      words: "Shoko responded with HTTP 500.",
    });
  });

  it("has only what tells a page kept, and no key", async () => {
    fakeShoko(HOME, { apiKey: KEY });
    await askLibrary();
    const { "shokoNhanced.library": kept } =
      await browser.storage.local.get("shokoNhanced.library");
    expect(
      Object.keys((kept as { series: object[] }).series[0] ?? {}).toSorted(),
    ).toEqual([
      "anidb",
      "english",
      "here",
      "id",
      "japanese",
      "mal",
      "missing",
      "name",
      "romaji",
      "total",
      "year",
    ]);
    expect(JSON.stringify(kept)).not.toContain(KEY);
  });
});

describe("the episodes of a series", () => {
  it("are asked for where a page is of one and not all are there", async () => {
    const shoko = fakeShoko(HOME, { apiKey: KEY });
    await askAbout(HSTREAM, {});
    expect(await says(HSTREAM)).toBe("✓");
    expect(paths(shoko)).toEqual(["/Series", "/Series/11/Episode"]);

    // All of the second season is there, and a series' page says no episode.
    await askAbout(page("https://hstream.moe/hentai/neko-to-denchi-s2-1"), {});
    await askAbout(ANIDB, {});
    expect(shoko.arrived).toHaveLength(2);
  });

  it("are asked for once where the popup and the icon want them at once", async () => {
    const shoko = fakeShoko(HOME, { apiKey: KEY });
    await askLibrary();
    await Promise.all([askAbout(HSTREAM, {}), askAbout(HSTREAM, { episodes: true })]);
    expect(paths(shoko)).toEqual(["/Series", "/Series/11/Episode"]);
  });

  it("are asked for whatever the page is where the popup says them", async () => {
    const shoko = fakeShoko(HOME, { apiKey: KEY });
    await askAbout(ANIDB, { episodes: true });
    expect((await look(ANIDB)).episodes).toEqual({ here: [1, 2], out: [1, 2, 3] });

    wait(FRESH - 1);
    await askAbout(ANIDB, { episodes: true });
    expect(shoko.arrived).toHaveLength(2);
  });

  it("are what the newer answer says, where the two differ", async () => {
    const shoko = fakeShoko(HOME, { apiKey: KEY });
    await askAbout(ANIDB, { episodes: true });
    const all = CAT.episodes.map((episode) => ({ ...episode, files: 1 }));
    shoko.series = [{ ...CAT, episodes: all }];

    // The library says more by now: which ones, it does not.
    wait(1_000);
    await askLibrary();
    expect((await look(ANIDB)).episodes).toBeNull();
    expect(await says(ANIDB)).toBe("✓");

    shoko.series = [CAT];
    wait(1_000);
    await askAbout(HSTREAM, { now: true });
    expect(await says(ANIDB)).toBe("2/3");
  });
});

describe("an episode's page of AniDB's", () => {
  it("is told once Shoko says of which series it is", async () => {
    const shoko = fakeShoko(HOME, { apiKey: KEY });
    await askAbout(EPISODE_3, {});
    expect(await look(EPISODE_3)).toMatchObject({
      told: { is: "there", series: { anidb: CAT.anidb }, episode: 3 },
    });
    expect(await says(EPISODE_3)).toBe("2/3");
    expect(paths(shoko).toSorted()).toEqual([
      "/Episode/AniDB/70003/Episode",
      "/Series",
      "/Series/11/Episode",
    ]);

    const unknown = page("https://anidb.net/e1");
    await askAbout(unknown, {});
    expect((await look(unknown)).told).toMatchObject({ is: "not" });
  });
});

describe("a page of AniList's", () => {
  it("is told by the number that AniList says it has on MyAnimeList, asked once", async () => {
    const { anilist } = fakeShoko(HOME, { apiKey: KEY });
    expect((await look(ANILIST)).told).toMatchObject({ is: "unknown", why: "asking" });

    await Promise.all([askAbout(ANILIST, {}), askAbout(ANILIST, {})]);
    await askAbout(ANILIST, { now: true });

    expect(await says(ANILIST)).toBe("2/3");
    expect(anilist.asked).toEqual([
      '{"query":"query($id:Int){Media(id:$id){id idMal isAdult}}","variables":{"id":700001}}',
    ]);
    expect(await LISTED.count()).toBe(1);
  });

  it("is asked without cookies, and with nothing of Shoko", async () => {
    const { requests } = fakeShoko(HOME, { apiKey: KEY });
    await askAbout(ANILIST, {});
    const [request] = requests.filter(({ address }) => address.includes("anilist"));
    expect(request?.init).toMatchObject({ method: "POST", credentials: "omit" });
    expect(JSON.stringify(request)).not.toMatch(new RegExp(`${KEY}|shoko`, "i"));
  });

  it("is left alone for a minute where it refuses", async () => {
    const { anilist } = fakeShoko(HOME, { apiKey: KEY });
    anilist.status = 429;
    await askAbout(ANILIST, {});
    anilist.status = null;
    wait(LEFT_ALONE - 1);
    await askAbout(ANILIST, {});
    await askAbout(page("https://anilist.co/anime/700002"), {});
    expect(anilist.asked).toHaveLength(1);

    wait(1);
    await askAbout(ANILIST, {});
    expect(anilist.asked).toHaveLength(2);
    expect(await says(ANILIST)).toBe("2/3");
  });

  it("can't be told where AniList has no such number, until the owner asks again", async () => {
    const { anilist } = fakeShoko(HOME, { apiKey: KEY });
    const at = page("https://anilist.co/anime/700003");
    await askAbout(at, {});
    await askAbout(at, {});
    expect((await look(at)).told).toMatchObject({ is: "unknown", why: "unlisted" });
    expect(anilist.asked).toHaveLength(1);
    await askAbout(at, { now: true });
    expect(anilist.asked).toHaveLength(2);
  });
});

it("goes by what the owner answered", async () => {
  fakeShoko(HOME, { apiKey: KEY });
  await askLibrary();
  await keepAnswers({ "hstream/neko-to-denchi": { is: CAT_2.anidb } });
  expect(await says(HSTREAM)).toBe("✓");
});
