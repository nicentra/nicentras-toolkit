// Shoko nHanced's states: its block of the popup over a page of each kind,
// beside Media Toolkit's, and its page of the options page before it has an
// address, connected, and with a Shoko that does not answer.
import { By } from "selenium-webdriver";
import { SERIES, type StandInSeries } from "../../src/test/shoko.ts";
import { PAGES } from "../../tests/e2e/anime-sites.ts";
import { button, field, inExtension, type } from "../../tests/e2e/pages.ts";
import type { ShokoServer } from "../../tests/e2e/stand-ins.ts";
import { TOKEN } from "./media-world.ts";
import type { Scene, State } from "./scene.ts";

const tool = "shoko-nhanced";

const KEY = "a made up key";

/** Longer than any picture takes: what was asked stays under way. */
const FOREVER = 10 * 60_000;

/** A long series with gaps, whose name is long too, and more of which is to come. */
const LONG: StandInSeries = {
  id: 21,
  anidb: 90_021,
  mal: [80_021],
  titles: [["x-jat", "Main", "Tonari no Machi no Chiisana Panya-san"]],
  name: "となりの町の小さなパン屋さんと雨の日にだけ開く不思議な図書館の物語 THE ANIMATION",
  aired: "2024-10-04",
  count: 26,
  episodes: Array.from({ length: 26 }, (_, at) => ({
    anidb: 71_000 + at,
    number: at + 1,
    files: at < 9 || (at > 11 && at < 20) || at === 22 ? 1 : 0,
    aired: at < 24 ? "2024-10-04" : "2999-01-01",
  })),
};

/** A third that a page's title may mean, beside the two seasons of the stand-in's. */
const UMI: StandInSeries = {
  id: 22,
  anidb: 90_022,
  mal: [],
  titles: [["x-jat", "Main", "Neko to Denchi 3: Umi"]],
  name: "猫と電池3 海",
  aired: "2023-05-26",
  count: 1,
  episodes: [{ anidb: 72_001, number: 1, files: 1, aired: "2023-05-26" }],
};

/** A Shoko that has all of these, whose address and key are kept. */
async function shokoKept(scene: Scene): Promise<ShokoServer> {
  const shoko = await scene.shoko({ apiKey: KEY, series: [...SERIES, LONG, UMI] });
  await scene.keep({ "shokoNhanced.shoko": { url: shoko.url, apiKey: KEY } });
  return shoko;
}

/** Wait until the page open in the current tab says `words`. */
const says = ({ waitFor }: Scene, words: string) =>
  waitFor(By.xpath(`//*[normalize-space() = "${words}"]`), `"${words}"`);

/**
 * Open the popup over `address`, and wait until it says `words`: as a page in
 * the tab behind the site's, which is in front for as long as the popup reads
 * it.
 */
async function popupOver(scene: Scene, address: string, words: string): Promise<void> {
  const { driver, page } = scene;
  const site = await driver.getWindowHandle();
  await driver.get(address);
  await driver.switchTo().newWindow("tab");
  await driver.get(page("popup.html"));
  await inExtension(
    driver,
    `const tabs = await browser.tabs.query({});
     const site = tabs.find(({ url }) => url.startsWith("https:"));
     await browser.tabs.update(site.id, { active: true });`,
  );
  await driver.navigate().refresh();
  await says(scene, words);
  // Brought to the front, it is drawn at full speed, and asks nothing anew.
  const own = await driver.getWindowHandle();
  await driver.switchTo().window(site);
  await driver.switchTo().window(own);
}

/** Press a button of the popup once it can be. */
async function press({ waitFor, waitUntil }: Scene, name: string) {
  const found = await waitFor(
    By.xpath(`//button[normalize-space() = '${name}']`),
    `"${name}"`,
  );
  await waitUntil(() => found.isEnabled(), `"${name}" being ready`);
  // A tab that was just brought to the front may not be laid out yet.
  const click = () =>
    found.click().then(
      () => true,
      () => false,
    );
  await waitUntil(click, `Pressing "${name}"`);
}

/** Wait until nothing is being asked any more. */
const settled = ({ waitUntil, driver }: Scene) =>
  waitUntil(
    async () =>
      (
        await driver.findElements(
          By.xpath("//button[normalize-space() = 'Look again']"),
        )
      ).length === 0 ||
      (await driver
        .findElement(By.xpath("//button[normalize-space() = 'Look again']"))
        .isEnabled()),
    "Having asked everything",
  );

const popup = (name: string, reach: (scene: Scene) => Promise<void>): State => ({
  tool,
  name,
  page: "popup",
  reach,
});

const openOptions = (scene: Scene) =>
  scene.driver.get(scene.page("options.html#shoko-nhanced"));

export const SHOKO_NHANCED_STATES: readonly State[] = [
  popup("no-address", (scene) =>
    popupOver(scene, PAGES.hstream, "Give Shoko's address to look this up."),
  ),
  popup("looking", async (scene) => {
    const shoko = await shokoKept(scene);
    shoko.answerAfter = FOREVER;
    await popupOver(scene, PAGES.hstream, "Looking it up…");
  }),
  popup("there", async (scene) => {
    await shokoKept(scene);
    await popupOver(scene, PAGES.hanime, "Episode 1 is there.");
    await settled(scene);
  }),
  // Its episodes are not answered yet: the lines are there, as high as they stay.
  popup("there-looking", async (scene) => {
    const shoko = await shokoKept(scene);
    await scene.driver.get(PAGES.malRegular);
    await scene.waitUntil(
      () => shoko.arrived.length > 0,
      "Asking Shoko for its series",
    );
    shoko.answerAfter = FOREVER;
    await popupOver(scene, PAGES.hstream, "Looking for episode 3…");
  }),
  popup("not-this-episode", async (scene) => {
    await shokoKept(scene);
    await scene.keep({
      "mediaToolkit.address": scene.app.url,
      "mediaToolkit.token": TOKEN,
    });
    await popupOver(scene, PAGES.hstream, "Episode 3 is not there.");
    await settled(scene);
  }),
  popup("all-there", async (scene) => {
    await shokoKept(scene);
    await popupOver(scene, PAGES.mal, "You have all 2 episodes.");
    await settled(scene);
  }),
  popup("long", async (scene) => {
    await shokoKept(scene);
    await popupOver(
      scene,
      "https://myanimelist.net/anime/80021",
      "You have 1–9, 13–20 and 23 of 24 so far.",
    );
    await settled(scene);
  }),
  popup("maybe", async (scene) => {
    await shokoKept(scene);
    await popupOver(
      scene,
      "https://hstream.moe/hentai/neko-to-denchi-s3-1",
      "Maybe this one?",
    );
    await settled(scene);
  }),
  popup("said", async (scene) => {
    await shokoKept(scene);
    await popupOver(scene, PAGES.close, "Maybe this one?");
    await press(scene, "Yes, this one");
    await says(scene, "Episode 1 is there.");
    await settled(scene);
  }),
  popup("said-none", async (scene) => {
    await shokoKept(scene);
    await popupOver(scene, PAGES.close, "Maybe this one?");
    await press(scene, "None of these");
    await says(scene, "You said: none of these.");
    await settled(scene);
  }),
  popup("not-there", async (scene) => {
    await shokoKept(scene);
    await popupOver(scene, PAGES.other, "Not in your Shoko.");
    await settled(scene);
  }),
  popup("unlisted", async (scene) => {
    await shokoKept(scene);
    await popupOver(
      scene,
      "https://anilist.co/anime/700003",
      "AniList does not name this series' page on MyAnimeList, by which Shoko would know it.",
    );
    await settled(scene);
  }),
  popup("not-answering", async (scene) => {
    const shoko = await shokoKept(scene);
    await popupOver(scene, PAGES.hanime, "Episode 1 is there.");
    shoko.broken = 500;
    await press(scene, "Look again");
    await scene.waitFor(By.css("[role=alert]"), "What stood in the way");
    await settled(scene);
  }),
  popup("never-answered", async (scene) => {
    const shoko = await shokoKept(scene);
    await shoko.close();
    await popupOver(scene, PAGES.hanime, "Could not reach Shoko.");
    await settled(scene);
  }),
  // Over a regular anime it does not have, the popup is Media Toolkit's alone.
  popup("no-block", async (scene) => {
    await shokoKept(scene);
    await popupOver(scene, PAGES.malRegular, "Media Toolkit");
  }),
  {
    tool,
    name: "no-address",
    page: "options",
    reach: async (scene) => {
      await openOptions(scene);
      await says(scene, "Series you answered for");
    },
  },
  // As an update that brings the tool leaves it: Firefox lets it into none of its sites.
  {
    tool,
    name: "no-sites",
    page: "options",
    reach: async (scene) => {
      await openOptions(scene);
      await inExtension(
        scene.driver,
        `await browser.permissions.remove({
           origins: [...browser.runtime.getManifest().content_scripts
             .find(({ matches }) => matches.includes("https://anidb.net/*")).matches,
             "https://graphql.anilist.co/*"],
         });`,
      );
      await scene.waitFor(By.css("[role=alert]"), "What stands in the way");
      await says(scene, "Series you answered for");
    },
  },
  {
    tool,
    name: "connected",
    page: "options",
    reach: async (scene) => {
      const shoko = await scene.shoko({ apiKey: KEY });
      await scene.keep({
        "shokoNhanced.answers": {
          "hstream/yukidaruma-koujou": { is: 90_003 },
          "hanime/hoshi-no-mise": { not: [90_001] },
        },
      });
      await openOptions(scene);
      await says(scene, "Series you answered for");
      await type(scene.driver, field(scene.driver, "Address"), shoko.url);
      await type(scene.driver, field(scene.driver, "API key"), KEY);
      await button(scene.driver, "Test connection").click();
      await says(scene, "Connected to Shoko 6.0.1: it has 4 series.");
      await says(scene, "4 series");
    },
  },
  {
    tool,
    name: "not-answering",
    page: "options",
    reach: async (scene) => {
      const shoko = await shokoKept(scene);
      await openOptions(scene);
      await press(scene, "Ask again now");
      await says(scene, "6 series");
      await shoko.close();
      await press(scene, "Ask again now");
      await scene.waitFor(
        By.xpath("//*[starts-with(normalize-space(), 'Could not reach Shoko.')]"),
        "What stood in the way",
      );
    },
  },
];
