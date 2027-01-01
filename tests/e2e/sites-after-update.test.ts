// A tool that an update brings, in a real Firefox: Firefox lets the extension
// into none of its sites, and asks for none of them, so that the toolbar's icon
// says nothing of a page there. The tool's page of the options page says so,
// and the click that tests the connection to Shoko has Firefox ask for them.
import type { WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { type AnimeSites, PAGES, standInAnimeSites } from "./anime-sites.ts";
import { type Manifest, startFirefox, type Toolkit } from "./firefox.ts";
import { button, field, inExtension, type } from "./pages.ts";
import { type ShokoServer, standInShoko } from "./stand-ins.ts";

const KEY = "a made up key";

let toolkit: Toolkit;
let shoko: ShokoServer;
let anime: AnimeSites;

/** The extension as it was before it had Shoko nHanced. */
function withoutShoko(manifest: Manifest): void {
  manifest.content_scripts = manifest.content_scripts.filter(
    ({ matches }) => !matches.includes("https://anidb.net/*"),
  );
  manifest.host_permissions = manifest.host_permissions.filter(
    (origin) => !origin.includes("anilist"),
  );
}

beforeAll(async () => {
  shoko = await standInShoko({ apiKey: KEY });
  anime = standInAnimeSites();
  toolkit = await startFirefox({ sites: anime.sites, updatedFrom: withoutShoko });
});

afterAll(async () => {
  await toolkit?.quit();
  await shoko?.close();
});

/** What the toolbar's icon says of the tab that is not the extension's own. */
const icon = (driver: WebDriver) =>
  inExtension<string>(
    driver,
    `const tab = (await browser.tabs.query({})).find(
       ({ url }) => !url?.startsWith("moz-extension:"),
     );
     return browser.action.getBadgeText({ tabId: tab.id });`,
  );

it("is let into its sites by the click that sets it up", async () => {
  const { driver } = toolkit;
  await driver.get(PAGES.anidb);
  const site = await driver.getWindowHandle();
  await driver.switchTo().newWindow("tab");
  const own = await driver.getWindowHandle();
  await driver.get(toolkit.page("options.html#shoko-nhanced"));
  const page = () => driver.findElement({ css: "main" }).getText();
  await driver.wait(
    async () =>
      (await page()).includes(
        "Firefox does not let the extension into AniDB, AniList, MyAnimeList, hanime.tv, hstream.moe, and AniList's API",
      ),
    15_000,
    "The options page does not say which sites are missing.",
  );

  await type(driver, field(driver, "Address"), shoko.url);
  await type(driver, field(driver, "API key"), KEY);
  await button(driver, "Test connection").click();
  await driver.wait(
    async () => (await page()).includes("Connected to Shoko 6.0.1"),
    15_000,
    "The connection was not tested.",
  );
  expect(await page()).not.toContain("Firefox does not let the extension into");

  // The next page there is said at once, without a click on the icon.
  await driver.switchTo().window(site);
  await driver.navigate().refresh();
  await driver.switchTo().window(own);
  await driver.wait(
    async () => (await icon(driver)) === "2/3",
    15_000,
    "The icon says nothing of AniDB's page.",
  );
});
