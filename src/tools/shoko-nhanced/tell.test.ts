import { describe, expect, test } from "vitest";
import type { Series } from "./series";
import { type Page, SAYS_NOTHING } from "./sites";
import { type Answers, type Known, tell } from "./tell";

// Every title here is made up. What their forms are after, each host's are:
// how a name ends in an address, and how a heading has it.

let last = 0;

/** A series of the collection, by its main title. */
function kept(romaji: string, more: Partial<Series> = {}): Series {
  last += 1;
  const total = more.total ?? null;
  return {
    id: last,
    anidb: 1000 + last,
    mal: [],
    name: romaji,
    romaji: [romaji],
    english: [],
    japanese: [],
    year: null,
    here: total ?? 1,
    missing: 0,
    total,
    ...more,
  };
}

const page = (url: string, says: Partial<Page> = {}): Page => ({
  ...SAYS_NOTHING,
  ...says,
  url,
});

/** An episode's page of hanime.tv's. */
const hanime = (name: string, heading: string | null = null, ...titles: string[]) =>
  page(`https://hanime.tv/videos/hentai/${name}`, { heading, titles });

/** An episode's page of hstream.moe's, of the series it leads to. */
const hstream = (series: string, n: number, heading: string, japanese = "") =>
  page(`https://hstream.moe/hentai/${series}-${n}`, {
    heading: `${heading} - ${n}`,
    headingLink: `https://hstream.moe/hentai/${series}`,
    titles: [japanese],
  });

/** What is told, in one line: "there: Neko to Denchi, 2". */
function told(series: readonly Series[], at: Page, known?: Known): string {
  const answer = tell(series, at, known);
  const one = (found: { series: Series; episode: number | null }) =>
    found.series.name + (found.episode ? `, ${found.episode}` : "");
  if (answer.is === "there") return `there: ${one(answer)}`;
  if (answer.is === "maybe") return `maybe: ${answer.candidates.map(one).join(" | ")}`;
  return answer.is;
}

const CAT = kept("Neko to Denchi", { japanese: ["猫と電池"], total: 3 });
const CAT_2 = kept("Neko to Denchi 2", { japanese: ["猫と電池2"], total: 2 });
const SNOW = kept("Yukidaruma Koujou The Animation", {
  english: ["Snowman Factory"],
  japanese: ["雪だるま工場"],
  total: 2,
});
const FISH = kept("Sakana Densha", { japanese: ["魚電車"], total: 1 });
const ALL = [CAT, CAT_2, SNOW, FISH];

describe("a page of no series", () => {
  test.each([
    "https://hanime.tv/",
    "https://hanime.tv/search",
    "https://hstream.moe/hentai",
    "https://hstream.moe/search?order=latest",
    "https://anilist.co/user/somebody",
    "https://anilist.co/manga/12/Neko",
    "https://myanimelist.net/topanime.php",
    "https://myanimelist.net/manga/12/Neko",
    "https://anidb.net/character/12",
    "https://anidb.net/perl-bin/animedb.pl?show=main",
    "https://example.com/hentai/neko-to-denchi-1",
    "about:blank",
    "",
  ])("is about nothing: %s", (url) => {
    expect(told(ALL, page(url))).toBe("nothing");
  });
});

describe("a page that has the series' number", () => {
  const lone = kept("Tansu no Uta", { anidb: 16361, mal: [52244] });
  const all = [...ALL, lone];

  test.each([
    "https://anidb.net/anime/16361",
    "https://anidb.net/anime/16361/relation",
    "https://anidb.net/a16361",
    "https://anidb.net/perl-bin/animedb.pl?show=anime&aid=16361",
    "https://myanimelist.net/anime/52244/Tansu_no_Uta",
    "https://myanimelist.net/anime/52244",
    "https://myanimelist.net/anime/52244/Tansu_no_Uta/episode/2",
  ])("is told by it: %s", (url) => {
    expect(told(all, page(url))).toBe("there: Tansu no Uta");
  });

  test("is not there where the number is none of the collection's", () => {
    expect(told(all, page("https://anidb.net/anime/1636"))).toBe("not");
    expect(told(all, page("https://myanimelist.net/anime/5224/Neko_to_Denchi"))).toBe(
      "not",
    );
  });

  test("says itself whether it is of a regular anime, on MyAnimeList", () => {
    const rated = (rating: string | null) =>
      tell(all, page("https://myanimelist.net/anime/12", { rating }));
    expect(rated("Rx - Hentai")).toMatchObject({ is: "not", regular: false });
    expect(rated("R - 17+ (violence & profanity)")).toMatchObject({ regular: true });
    expect(rated(null)).toMatchObject({ regular: false });
  });

  test("is told on AniList by the number that it has on MyAnimeList", () => {
    const at = page("https://anilist.co/anime/151414/Tansu-no-Uta/characters");
    expect(tell(all, at)).toMatchObject({ is: "unknown", why: "asking" });
    expect(told(all, at, { anilist: { mal: 52244, adult: true } })).toBe(
      "there: Tansu no Uta",
    );
    expect(tell(all, at, { anilist: { mal: 1, adult: false } })).toMatchObject({
      is: "not",
      regular: true,
    });
    expect(tell(all, at, { anilist: { mal: 1, adult: true } })).toMatchObject({
      is: "not",
      regular: false,
    });
    expect(tell(all, at, { anilist: { mal: null, adult: true } })).toMatchObject({
      is: "unknown",
      why: "unlisted",
    });
  });

  test("is told by what Shoko says of an episode's number", () => {
    for (const url of [
      "https://anidb.net/episode/256633",
      "https://anidb.net/e256633",
    ]) {
      expect(told(all, page(url))).toBe("unknown");
      expect(told(all, page(url), { episode: { anidb: 16361, episode: 2 } })).toBe(
        "there: Tansu no Uta, 2",
      );
      expect(told(all, page(url), { episode: null })).toBe("not");
    }
  });

  test("is asked about where several of the collection have the number", () => {
    const first = kept("Umi no Hako: Asa", { mal: [77] });
    const second = kept("Umi no Hako: Yoru", { mal: [77] });
    const at = page("https://myanimelist.net/anime/77/Umi_no_Hako");
    expect(told([first, second], at)).toBe(
      "maybe: Umi no Hako: Asa | Umi no Hako: Yoru",
    );
    expect(
      told([first, second], at, { answers: { "mal/77": { is: second.anidb } } }),
    ).toBe("there: Umi no Hako: Yoru");
    const none = { not: [first.anidb, second.anidb] };
    expect(tell([first, second], at, { answers: { "mal/77": none } })).toMatchObject({
      is: "not",
      said: ["mal/77"],
    });
  });
});

describe("a page that has the series' title", () => {
  test.each([
    ["neko-to-denchi-1", "Neko to Denchi 1", "Neko to Denchi, 1"],
    ["neko-to-denchi-3", "Neko to Denchi 3", "Neko to Denchi, 3"],
    ["neko-to-denchi-2-ep-1", "Neko to Denchi 2 Ep 1", "Neko to Denchi 2, 1"],
    ["neko-to-denchi-2-episode-2", "Neko to Denchi 2 2", "Neko to Denchi 2, 2"],
    ["neko-to-denchi-season-2", "Neko to Denchi Season 2", "Neko to Denchi 2"],
    ["yukidaruma-koujou-the-animation-1", null, "Yukidaruma Koujou The Animation, 1"],
    ["yuki-daruma-koujou-ova-1", null, "Yukidaruma Koujou The Animation, 1"],
    ["sakana-densha", "Sakana Densha", "Sakana Densha"],
  ])("is there on hanime.tv: %s", (name, heading, found) => {
    expect(told(ALL, hanime(name, heading))).toBe(`there: ${found}`);
  });

  test.each([
    ["neko-to-denchi", 2, "Neko to Denchi!", "猫と電池", "Neko to Denchi, 2"],
    ["neko-to-denchi-s2", 1, "Neko to Denchi! 2", "猫と電池", "Neko to Denchi 2, 1"],
    [
      "neko-to-denchi-2-the-animation",
      1,
      "Neko to Denchi 2",
      "",
      "Neko to Denchi 2, 1",
    ],
    [
      "neko-to-denchi-ii-the-animation",
      1,
      "Neko to Denchi II",
      "",
      "Neko to Denchi 2, 1",
    ],
    [
      "yukidaruma-koujou-the-animation",
      1,
      "Yukidaruma Koujou The Animation",
      "雪だるま工場 THE ANIMATION",
      "Yukidaruma Koujou The Animation, 1",
    ],
  ])("is there on hstream.moe: %s-%d", (name, n, heading, japanese, found) => {
    expect(told(ALL, hstream(name, n, heading, japanese))).toBe(`there: ${found}`);
  });

  test("is there on a series' own page, which has no episode", () => {
    expect(told(ALL, page("https://hstream.moe/hentai/neko-to-denchi-s2"))).toBe(
      "there: Neko to Denchi 2",
    );
    const numbered = kept("Kyoushitsu 5");
    expect(
      told(
        [numbered],
        page("https://hstream.moe/hentai/kyoushitsu-5", {
          heading: "Kyoushitsu 5",
          headingLink: "https://hstream.moe/hentai/kyoushitsu-5",
        }),
      ),
    ).toBe("there: Kyoushitsu 5");
  });

  test("is there by its heading, where its address has another title", () => {
    expect(told(ALL, hanime("yuki-no-machi-1", "Snowman Factory 1"))).toBe(
      "there: Yukidaruma Koujou The Animation, 1",
    );
  });

  test("is not there where nothing is alike", () => {
    expect(told(ALL, hanime("tansu-no-uta-1", "Tansu no Uta 1", "箪笥の唄"))).toBe(
      "not",
    );
    expect(told([], hanime("neko-to-denchi-1"))).toBe("not");
  });
});

describe("another season", () => {
  test("is asked about, not taken for the one that is there", () => {
    expect(
      told([CAT], hstream("neko-to-denchi-s2", 1, "Neko to Denchi 2", "猫と電池")),
    ).toBe("maybe: Neko to Denchi, 1");
    expect(
      told([CAT_2], hstream("neko-to-denchi", 1, "Neko to Denchi", "猫と電池")),
    ).toBe("maybe: Neko to Denchi 2, 1");
    expect(told([CAT, CAT_2], hanime("neko-to-denchi-season-3"))).toMatch(/^maybe: /);
  });

  test("is asked about where a season has the first one's title beside its own", () => {
    const second = kept("Neko to Denchi: Umi", {
      english: ["Neko to Denchi", "Neko to Denchi 2"],
    });
    expect(told([second], hanime("neko-to-denchi-1"))).toBe(
      "maybe: Neko to Denchi: Umi, 1",
    );
  });

  test("is asked about where only the Japanese title says it", () => {
    expect(
      told([CAT], hstream("neko-to-denchi", 1, "Neko to Denchi", "猫と電池 第2期")),
    ).toBe("maybe: Neko to Denchi, 1");
    // It says no more than the series does itself.
    const named = kept("Neko to Denchi: Umi", { japanese: ["猫と電池2"] });
    expect(
      told(
        [named],
        hstream("neko-to-denchi-umi", 1, "Neko to Denchi: Umi", "猫と電池2"),
      ),
    ).toBe("there: Neko to Denchi: Umi, 1");
  });

  test("is not read into an episode's number behind the Japanese title", () => {
    expect(
      told([CAT], hanime("neko-to-denchi-3", "Neko to Denchi 3", "猫と電池 3")),
    ).toBe("there: Neko to Denchi, 3");
  });

  test("is asked about where the address and the heading say two", () => {
    expect(told(ALL, hstream("neko-to-denchi-s2", 1, "Neko to Denchi 3"))).toMatch(
      /^maybe: Neko to Denchi 2, 1/,
    );
  });

  test("can be a year", () => {
    const old = kept("Neko to Denchi", { year: 2004 });
    const again = kept("Neko to Denchi (2018)", { year: 2018 });
    expect(told([old, again], hanime("neko-to-denchi-2018-ep-1"))).toBe(
      "there: Neko to Denchi (2018), 1",
    );
    expect(told([old, again], hanime("neko-to-denchi-ep-1"))).toBe(
      "there: Neko to Denchi, 1",
    );
    expect(told([old], hanime("neko-to-denchi-2018-ep-1"))).toBe(
      "maybe: Neko to Denchi, 1",
    );
    expect(told([again], hanime("neko-to-denchi-ep-1"))).toBe(
      "maybe: Neko to Denchi (2018), 1",
    );
    // Also where it has the title without the year beside its main one.
    const both = kept("Neko to Denchi (2018)", {
      year: 2018,
      english: ["Neko to Denchi"],
      japanese: ["猫と電池"],
    });
    expect(told([both], hanime("neko-to-denchi-ep-1", null, "猫と電池"))).toBe(
      "maybe: Neko to Denchi (2018), 1",
    );
    // By when it began, where its title does not say it.
    const unsaid = kept("Neko to Denchi", { year: 2018 });
    expect(told([unsaid], hanime("neko-to-denchi-2018-ep-1"))).toBe(
      "there: Neko to Denchi, 1",
    );
  });
});

describe("a number at the end of hanime.tv's address", () => {
  const alone = kept("Neko to Denchi", { total: 1 });
  const second = kept("Neko to Denchi 2", { total: 1 });
  const at = hanime("neko-to-denchi-2", "Neko to Denchi 2", "猫と電池");

  test("is an episode", () => {
    expect(told([CAT], at)).toBe("there: Neko to Denchi, 2");
    // The second season has episodes of its own, which would say both.
    expect(told([CAT, CAT_2], at)).toBe("there: Neko to Denchi, 2");
  });

  test("is the season where the first one has too few episodes", () => {
    expect(told([alone, second], at)).toBe("there: Neko to Denchi 2");
  });

  test("is asked about where both can be", () => {
    expect(told([CAT, second], at)).toBe("maybe: Neko to Denchi, 2 | Neko to Denchi 2");
    expect(told([second], at)).toBe("maybe: Neko to Denchi 2");
    expect(told([alone], at)).toBe("maybe: Neko to Denchi");
  });

  test("is an episode alone on hstream.moe, where the season is written otherwise", () => {
    expect(
      told([alone, second], page("https://hstream.moe/hentai/neko-to-denchi-2")),
    ).toBe("maybe: Neko to Denchi, 2 | Neko to Denchi 2, 2");
  });
});

describe("what is alike and not equal", () => {
  test("is asked about, the likeliest first, three at most", () => {
    const lily = kept("Himegimi Liria no Hako");
    const marie = kept("Himegimi Mariria no Hako");
    expect(told([marie, lily], hanime("himegimi-riria-no-hako-1"))).toBe(
      "maybe: Himegimi Liria no Hako, 1 | Himegimi Mariria no Hako, 1",
    );
    const many = ["a", "b", "c", "d"].map((letter) =>
      kept(`Himegimi no Hako ${letter}`),
    );
    expect(tell(many, hanime("himegimi-no-hako-1"))).toMatchObject({
      candidates: [{}, {}, {}],
    });
  });

  test("is never taken for it by likeness alone", () => {
    const lily = kept("Himegimi Liria no Hako", { japanese: ["姫君リリア"] });
    expect(
      told([lily], hanime("himegimi-oriria-no-hako-1", null, "姫君オリリア")),
    ).toBe("maybe: Himegimi Liria no Hako, 1");
  });

  test("is there where the Japanese title is equal and a word spelled otherwise", () => {
    const series = kept("Mite Kudasai Densha", { japanese: ["見てください電車"] });
    const at = (japanese: string) =>
      hstream("mite-kudasaii-densha", 1, "Mite Kudasaii Densha", japanese);
    expect(told([series], at("見てください電車"))).toBe(
      "there: Mite Kudasai Densha, 1",
    );
    expect(told([series], at("乗ってください電車"))).toBe(
      "maybe: Mite Kudasai Densha, 1",
    );
  });

  describe("and has a Japanese title that is one series' alone", () => {
    const long = kept("Yukidaruma Koujou: Kita no Machi no Monogatari", {
      japanese: ["雪だるま工場 北の町の物語"],
    });
    const title = "雪だるま工場～北の町の物語～";

    test("is there where the site leaves out how the title goes on", () => {
      const at = hstream("yukidaruma-koujou", 1, "Yukidaruma Koujou", title);
      expect(told([...ALL.slice(0, 2), long], at)).toBe(
        "there: Yukidaruma Koujou: Kita no Machi no Monogatari, 1",
      );
      // A short word that many begin with will do then.
      const hut = kept("Koya: Kita no Machi", { japanese: ["小屋 北の町"] });
      expect(told([hut], hanime("koya-1", "Koya 1", "小屋～北の町～"))).toBe(
        "there: Koya: Kita no Machi, 1",
      );
    });

    test("is there where a word of it is another one", () => {
      const series = kept("Kita ni Nakama ga Dekita Wake", {
        japanese: ["北に仲間ができた訳"],
      });
      const at = hanime("kita-ni-nakawa-ga-dekita-wake-1", null, "北に仲間ができた訳");
      expect(told([series], at)).toBe("there: Kita ni Nakama ga Dekita Wake, 1");
    });

    test("is there where the season stands before the rest of it", () => {
      const second = kept("Neko to Denchi 2: Umibe no Machi", {
        japanese: ["猫と電池2 -海辺の町-", "猫と電池2"],
      });
      const at = hstream("neko-to-denchi-s2", 3, "Neko to Denchi 2", "猫と電池2");
      expect(told([CAT, second], at)).toBe(
        "there: Neko to Denchi 2: Umibe no Machi, 3",
      );
      const first = hstream("neko-to-denchi", 9, "Neko to Denchi", "猫と電池2");
      expect(told([second], first)).toMatch(/^maybe: /);
    });

    test("is asked about where the page says more than the series' title", () => {
      const at = hstream(
        "yukidaruma-koujou-umi-no-hako",
        1,
        "Yukidaruma Koujou: Umi no Hako",
        "雪だるま工場",
      );
      expect(told([SNOW], at)).toBe("maybe: Yukidaruma Koujou The Animation, 1");
    });

    test("is asked about where two have it", () => {
      const other = kept("Yukidaruma Koujou: Minami", { japanese: long.japanese });
      const at = hstream("yukidaruma-koujou", 1, "Yukidaruma Koujou", title);
      expect(told([long, other], at)).toMatch(/^maybe: .* \| /);
    });
  });

  test("is asked about where a number in the middle differs, whatever the Japanese title", () => {
    const second = kept("Neko 2: Umibe no Machi no Denchiya", { japanese: ["猫"] });
    expect(
      told([second], hanime("neko-umibe-no-machi-no-denchiya-1", null, "猫")),
    ).toBe("maybe: Neko 2: Umibe no Machi no Denchiya, 1");
  });

  test("is asked about where only the Japanese title is equal", () => {
    expect(told(ALL, hanime("umi-no-hako-1", "Umi no Hako 1", "雪だるま工場"))).toBe(
      "maybe: Yukidaruma Koujou The Animation, 1",
    );
  });

  test("is asked about where the one has words the other leaves out", () => {
    const long = kept("Yukidaruma Koujou: Kita no Machi no Monogatari");
    expect(told([long], hstream("yukidaruma-koujou", 1, "Yukidaruma Koujou"))).toBe(
      "maybe: Yukidaruma Koujou: Kita no Machi no Monogatari, 1",
    );
    expect(told([SNOW], hanime("yukidaruma-koujou-special"))).toBe(
      "maybe: Yukidaruma Koujou The Animation",
    );
  });
});

describe("what speaks against an equal title", () => {
  test("is a Japanese title that is another series' of the collection", () => {
    expect(
      told(ALL, hanime("sakana-densha-1", "Sakana Densha 1", "雪だるま工場")),
    ).toMatch(/^maybe: Sakana Densha, 1/);
    // One that is nobody's says nothing.
    expect(told(ALL, hanime("sakana-densha-1", "Sakana Densha 1", "海の箱"))).toBe(
      "there: Sakana Densha, 1",
    );
  });

  test("is not the Japanese title of the season before", () => {
    const sequel = kept("Yukidaruma Koujou Kanketsuhen", {
      japanese: ["雪だるま工場 完結編"],
    });
    const at = hanime("yukidaruma-koujou-kanketsuhen-1", null, "雪だるま工場");
    expect(told([SNOW, sequel], at)).toBe("there: Yukidaruma Koujou Kanketsuhen, 1");
    // The other way round it is: the page is of what goes on from the first.
    const first = hanime("yukidaruma-koujou-1", null, "雪だるま工場 完結編");
    expect(told([SNOW, sequel], first)).toMatch(/^maybe: /);
  });

  test("is an episode that the series does not have", () => {
    expect(told([SNOW], hstream("yukidaruma-koujou", 4, "Yukidaruma Koujou"))).toBe(
      "maybe: Yukidaruma Koujou The Animation, 4",
    );
    const unknown = kept("Yukidaruma Koujou", { total: null });
    expect(told([unknown], hstream("yukidaruma-koujou", 4, "Yukidaruma Koujou"))).toBe(
      "there: Yukidaruma Koujou, 4",
    );
  });

  test("is another series that fits as well, but for the one with the Japanese title", () => {
    const one = kept("Umi no Hako", { japanese: ["海の箱"] });
    const other = kept("Umi no Hako", { japanese: ["膿の箱"] });
    expect(told([one, other], hanime("umi-no-hako-1"))).toBe(
      "maybe: Umi no Hako, 1 | Umi no Hako, 1",
    );
    expect(tell([one, other], hanime("umi-no-hako-1", null, "膿の箱"))).toMatchObject({
      is: "there",
      series: other,
    });
  });
});

describe("what the owner answered", () => {
  const lone = kept("Himegimi Liria no Hako", { total: 2 });
  const second = kept("Neko to Denchi 2", { total: 1 });
  const alone = kept("Neko to Denchi", { total: 1 });

  /** The answers once the owner said "Yes, this one" or "None of these" on a page. */
  function after(series: Series[], at: Page, is: Series | null): Answers {
    const answer = tell(series, at);
    if (answer.is !== "maybe") throw new Error(`Nothing was asked: ${answer.is}`);
    const { candidates } = answer;
    const [key = ""] = candidates
      .filter((one) => one.series === is)
      .map((one) => one.key);
    if (is) return { [key]: { is: is.anidb } };
    const keys = [...new Set(candidates.map((one) => one.key))];
    return Object.fromEntries(
      keys.map((one) => [
        one,
        { not: candidates.filter((c) => c.key === one).map((c) => c.series.anidb) },
      ]),
    );
  }

  test("is known on every episode, and on no other site", () => {
    const answers = after([lone], hanime("himegimi-riria-no-hako-1"), lone);
    expect(answers).toEqual({ "hanime/himegimi-riria-no-hako": { is: lone.anidb } });
    expect(tell([lone], hanime("himegimi-riria-no-hako-2"), { answers })).toEqual({
      is: "there",
      series: lone,
      episode: 2,
      said: ["hanime/himegimi-riria-no-hako"],
    });
    expect(
      told([lone], hstream("himegimi-riria-no-hako", 2, "Himegimi Riria no Hako"), {
        answers,
      }),
    ).toBe("maybe: Himegimi Liria no Hako, 2");
  });

  test("is that it is none of them, and nothing is asked any more", () => {
    const answers = after([lone], hanime("himegimi-riria-no-hako-1"), null);
    for (const n of [1, 2])
      expect(tell([lone], hanime(`himegimi-riria-no-hako-${n}`), { answers })).toEqual({
        is: "not",
        regular: false,
        said: ["hanime/himegimi-riria-no-hako"],
      });
    // One that came since, and is it.
    const came = kept("Himegimi Riria no Hako");
    expect(told([lone, came], hanime("himegimi-riria-no-hako-1"), { answers })).toBe(
      "there: Himegimi Riria no Hako, 1",
    );
  });

  test("goes by the page alone where the number can be a season's", () => {
    const at = hanime("neko-to-denchi-2");
    expect(after([alone], at, null)).toEqual({
      "hanime/neko-to-denchi-2": { not: [alone.anidb] },
    });
    const answers = after([alone], at, null);
    expect(told([alone], at, { answers })).toBe("not");
    // It is still the series of its first episode.
    expect(told([alone], hanime("neko-to-denchi-1"), { answers })).toBe(
      "there: Neko to Denchi, 1",
    );
    const yes = after([second], at, second);
    expect(yes).toEqual({ "hanime/neko-to-denchi-2": { is: second.anidb } });
    expect(told([second], at, { answers: yes })).toBe("there: Neko to Denchi 2");
    expect(told([second], hanime("neko-to-denchi-2-ep-1"), { answers: yes })).toBe(
      "there: Neko to Denchi 2, 1",
    );
  });

  test("is kept under each way to read the name, where both were asked", () => {
    const answers = after([CAT, second], hanime("neko-to-denchi-2"), null);
    expect(answers).toEqual({
      "hanime/neko-to-denchi": { not: [CAT.anidb] },
      "hanime/neko-to-denchi-2": { not: [second.anidb] },
    });
    expect(told([CAT, second], hanime("neko-to-denchi-2"), { answers })).toBe("not");
  });

  test("gives way to the season that is there, for an episode the series has not", () => {
    const answers = { "hanime/neko-no-denchi": { is: alone.anidb } };
    const other = kept("Neko no Denchi 2", { total: 1 });
    expect(told([alone, other], hanime("neko-no-denchi-2"), { answers })).toBe(
      "there: Neko no Denchi 2",
    );
    // With no such season there, every episode of the name is the series'.
    expect(told([alone], hanime("neko-no-denchi-2"), { answers })).toBe(
      "there: Neko to Denchi, 2",
    );
  });

  test("says nothing once the series is gone from Shoko", () => {
    const answers = { "hanime/himegimi-riria-no-hako": { is: 1 } };
    expect(told([lone], hanime("himegimi-riria-no-hako-1"), { answers })).toBe(
      "maybe: Himegimi Liria no Hako, 1",
    );
  });
});
