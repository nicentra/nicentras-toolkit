import { describe, expect, it, vi } from "vitest";
import { fakeShoko } from "../../test/fake-shoko";
import { CAT, FISH } from "../../test/shoko";
import { askEpisode, askEpisodes, askSeries, askVersion, seriesAddress } from "./shoko";

const SHOKO = { url: "http://shoko.example:8111", apiKey: "a made up key" };
const KEY = { apiKey: SHOKO.apiKey };

describe("Shoko asked", () => {
  it("gives each series' numbers, titles and counts, and nothing else of it", async () => {
    fakeShoko(SHOKO.url, KEY);

    const [cat] = await askSeries(SHOKO);

    expect(cat).toEqual({
      id: 11,
      anidb: 90_001,
      mal: [80_001],
      name: "猫と電池",
      romaji: ["Neko to Denchi"],
      english: ["The Cat and the Battery"],
      japanese: ["猫と電池"],
      year: 2018,
      here: 2,
      missing: 1,
      total: 3,
    });
  });

  it("passes over what is no series, and does not know a count of none", async () => {
    fakeShoko(SHOKO.url, {
      ...KEY,
      series: [
        { ...CAT, id: 0 },
        { ...CAT, count: 0 },
      ],
    });

    expect(await askSeries(SHOKO)).toEqual([expect.objectContaining({ total: null })]);
  });

  it("gives the episodes that are there, and those that came out, no specials", async () => {
    fakeShoko(SHOKO.url, KEY);

    expect(await askEpisodes(SHOKO, CAT.id)).toEqual({ here: [1, 2], out: [1, 2, 3] });
    // Its second is yet to come out.
    expect(await askEpisodes(SHOKO, FISH.id)).toEqual({ here: [1], out: [1] });
  });

  it("says of which series an episode is, and that it has none such", async () => {
    fakeShoko(SHOKO.url, KEY);

    expect(await askEpisode(SHOKO, 70_003)).toEqual({ anidb: 90_001, episode: 3 });
    expect(await askEpisode(SHOKO, 70_009)).toEqual({ anidb: 90_001, episode: null });
    expect(await askEpisode(SHOKO, 1)).toBeNull();
  });

  it("is asked with GET, for what is on the list and nothing else, the key in its header", async () => {
    const shoko = fakeShoko(SHOKO.url, KEY);

    await askVersion(SHOKO);
    await askSeries(SHOKO);
    await askEpisodes(SHOKO, CAT.id);
    await askEpisode(SHOKO, 70_003);

    expect(shoko.arrived).toEqual(
      [
        "/api/v3/Init/Version",
        "/api/v3/Series?pageSize=0&includeDataFrom=AniDB",
        "/api/v3/Series/11/Episode?pageSize=0&includeMissing=true&includeDataFrom=AniDB",
        "/api/v3/Episode/AniDB/70003/Episode?includeDataFrom=AniDB",
      ].map((path) => ({ method: "GET", path, apikey: SHOKO.apiKey })),
    );
    for (const { address, init } of shoko.requests) {
      expect(address).not.toContain(SHOKO.apiKey);
      expect(init).toMatchObject({ credentials: "omit", redirect: "manual" });
      expect(init.body).toBeUndefined();
    }
  });

  it("says what stood in the way, without the key or the address", async () => {
    const shoko = fakeShoko(SHOKO.url, KEY);
    const why = (asked: Promise<unknown>) =>
      asked.then(
        () => "nothing",
        (error: Error) => error.message,
      );

    expect(await why(askSeries({ ...SHOKO, apiKey: "another" }))).toBe(
      "Shoko refused the API key.",
    );
    expect(await why(askSeries({ ...SHOKO, apiKey: "" }))).toMatch(
      /^Shoko asks for an API key/,
    );
    expect(await why(askSeries({ ...SHOKO, url: "http://nobody.example" }))).toBe(
      "Could not reach Shoko.",
    );
    shoko.broken = 500;
    expect(await why(askSeries(SHOKO))).toBe("Shoko responded with HTTP 500.");
  });

  it("is not Shoko where the answer is none of its", async () => {
    for (const answer of ["<title>A router</title>", '{"List":"none"}', "[]"]) {
      vi.stubGlobal("fetch", async () => new Response(answer));
      await expect(askSeries(SHOKO)).rejects.toThrow(
        "What answers at this address is not Shoko.",
      );
    }
  });

  it("shows a series in its own pages, at the address the owner gave", () => {
    expect(seriesAddress({ ...SHOKO, url: "https://home.example/shoko/" }, 11)).toBe(
      "https://home.example/shoko/webui/collection/series/11",
    );
  });
});
