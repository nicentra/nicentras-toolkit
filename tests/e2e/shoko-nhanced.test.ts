// Shoko nHanced (#129) in a real Firefox, over the stand-ins of its five sites
// and of a Shoko: its address set on the options page, and the toolbar's icon
// says of a page of each site what it has; a page that goes on without a load
// is said as well; "Maybe this one?" answered in the popup holds for the next
// episode; and a background script that was stopped leaves the icon as it was
// and wakes for the next page.
import { By, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { SNOW } from "../../src/test/shoko.ts";
import { type AnimeSites, PAGES, standInAnimeSites } from "./anime-sites.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { button, field, inExtension, type } from "./pages.ts";
import { type ShokoServer, standInShoko } from "./stand-ins.ts";

const KEY = "a made up key";

let toolkit: Toolkit;
let shoko: ShokoServer;
let anime: AnimeSites;
/** A tab of the extension's own, which reads the icon of the others and is the popup. */
let own: string;
/** The tab that the sites' pages are opened in. */
let site: string;

beforeAll(async () => {
  shoko = await standInShoko({ apiKey: KEY });
  anime = standInAnimeSites();
  toolkit = await startFirefox({ sites: anime.sites });
  const { driver } = toolkit;
  await driver.get(toolkit.page("options.html#shoko-nhanced"));
  own = await driver.getWindowHandle();
  await driver.switchTo().newWindow("tab");
  site = await driver.getWindowHandle();
});

beforeEach(async () => {
  await toolkit.driver.switchTo().window(site);
});

afterAll(async () => {
  await toolkit?.quit();
  await shoko?.close();
});

/** Run `body` in the extension's own tab, with the site's in front, and come back to it. */
async function inOwn<T>(
  driver: WebDriver,
  body: (driver: WebDriver) => Promise<T>,
): Promise<T> {
  await driver.switchTo().window(own);
  try {
    return await body(driver);
  } finally {
    await driver.switchTo().window(site);
  }
}

type Icon = { url: string; text: string; title: string };

/** What the toolbar's icon says of the site's tab. */
const icon = (driver: WebDriver): Promise<Icon> =>
  inOwn(driver, () =>
    inExtension<Icon>(
      driver,
      `const [tab] = (await browser.tabs.query({})).filter(
         ({ url }) => !url.startsWith("moz-extension:"),
       );
       const of = { tabId: tab.id };
       return {
         url: tab.url,
         text: await browser.action.getBadgeText(of),
         title: await browser.action.getTitle(of),
       };`,
    ),
  );

/** Wait until the icon says `text` over the page that is open, with `title` as its tip. */
async function iconSays(driver: WebDriver, text: string, title: string): Promise<void> {
  let said: Icon | undefined;
  const wanted = async () => {
    said = await icon(driver);
    return said.text === text && said.title === title;
  };
  await driver.wait(wanted, 15_000).catch(() => {
    throw new Error(`The icon says ${JSON.stringify(said)}, not ${text}: ${title}`);
  });
}

const IT_IS = ["✓", "In your Shoko"] as const;
const SOME = ["2/3", "In your Shoko: 2 of 3 episodes"] as const;
const MAYBE = ["?", "Maybe in your Shoko"] as const;
const NOTHING = ["", "Nicentra's Toolkit"] as const;

/** Open the popup over the site's tab, as a page in the tab behind it. */
async function popupOver(driver: WebDriver): Promise<void> {
  await driver.switchTo().window(own);
  await driver.get(toolkit.page("popup.html"));
  // The tab the popup was opened over is the one in front.
  await inExtension(
    driver,
    `const tab = (await browser.tabs.query({})).find(
       ({ url }) => !url.startsWith("moz-extension:"),
     );
     await browser.tabs.update(tab.id, { active: true });`,
  );
  await driver.navigate().refresh();
}

/** Wait for what the popup says, and press a button of it: its tab is behind, where no pointer reaches it. */
const says = (driver: WebDriver, words: string) =>
  driver.wait(
    until.elementLocated(By.xpath(`//*[normalize-space(text()) = "${words}"]`)),
    15_000,
    `The popup does not say "${words}".`,
  );
async function press(driver: WebDriver, name: string): Promise<void> {
  const found = await driver.wait(
    until.elementLocated(By.xpath(`//button[normalize-space() = '${name}']`)),
    15_000,
  );
  await driver.wait(until.elementIsEnabled(found), 15_000);
  await driver.executeScript("arguments[0].click();", found);
}

it("says nothing before it has an address, and of an open page once the options page has it", async () => {
  const { driver } = toolkit;
  await driver.get(PAGES.hanime);
  expect(await icon(driver)).toMatchObject({ text: "" });

  await inOwn(driver, async () => {
    await type(driver, field(driver, "Address"), shoko.url);
    await type(driver, field(driver, "API key"), KEY);
    await button(driver, "Test connection").click();
    await says(driver, "Connected to Shoko 6.0.1: it has 4 series.");
  });

  await iconSays(driver, ...IT_IS);
  const page = await driver.getPageSource();
  expect(page).not.toContain(shoko.url);
  expect(page.toLowerCase()).not.toContain("shoko");
});

it("says of a page of each site what Shoko has, and nothing of what it has not", async () => {
  const { driver } = toolkit;
  const pages: [string, readonly [string, string]][] = [
    [PAGES.anidb, SOME],
    [PAGES.anidbEpisode, SOME],
    [PAGES.anilist, SOME],
    [PAGES.mal, IT_IS],
    [PAGES.malRegular, NOTHING],
    [PAGES.hanime, IT_IS],
    [PAGES.hstream, SOME],
    [PAGES.other, NOTHING],
  ];
  for (const [address, wanted] of pages) {
    await driver.get(address);
    await iconSays(driver, ...wanted);
  }
  // A reload says it anew: Firefox took the tab's mark away with the page.
  await driver.get(PAGES.hstream);
  await driver.navigate().refresh();
  await iconSays(driver, ...SOME);

  expect(anime.asked.map(({ cookie }) => cookie)).toEqual([undefined]);
  expect(shoko.arrived.filter(({ method }) => method !== "GET")).toEqual([]);
  expect(shoko.arrived.every(({ apikey }) => apikey === KEY)).toBe(true);
});

it("follows a page that goes to another without a load, and back", async () => {
  const { driver } = toolkit;
  await driver.get(PAGES.anilist);
  await iconSays(driver, ...SOME);
  const loaded = anime.visited.length;

  await driver.findElement(By.linkText("/anime/700002/Regular/")).click();
  await iconSays(driver, ...NOTHING);
  await driver.navigate().back();
  await iconSays(driver, ...SOME);
  await driver.findElement(By.linkText("/home")).click();
  await iconSays(driver, ...NOTHING);

  expect(anime.visited).toHaveLength(loaded);
});

it("asks in the popup which one it may be, and knows the next episode by the answer", async () => {
  const { driver } = toolkit;
  await driver.get(PAGES.close);
  await iconSays(driver, ...MAYBE);

  await popupOver(driver);
  await says(driver, "Maybe this one?");
  await says(driver, SNOW.name);
  await press(driver, "Yes, this one");
  await says(driver, "Episode 1 is there.");
  await says(driver, "You have episode 1 of 2.");
  await driver.switchTo().window(site);
  await iconSays(driver, ...IT_IS);

  await driver.get(PAGES.closeNext);
  await iconSays(driver, "1/2", "In your Shoko: 1 of 2 episodes");
  // The answer is the site's own: another one has its own names.
  await driver.get(PAGES.closeElsewhere);
  await iconSays(driver, ...MAYBE);

  await driver.get(PAGES.closeNext);
  await popupOver(driver);
  await press(driver, "Take it back");
  await says(driver, "Maybe this one?");
  expect(
    await driver.findElements(By.css("main [role=region], main section")),
  ).toHaveLength(2);
  await driver.switchTo().window(site);
  await iconSays(driver, ...MAYBE);
});

it("keeps what the icon says while the background script is stopped, and wakes for the next page", async () => {
  const { driver } = toolkit;
  await driver.get(PAGES.anilist);
  await iconSays(driver, ...SOME);

  await toolkit.stopBackground();
  expect((await toolkit.backgroundChanges()).at(-1)?.state).toBe("stopped");
  await iconSays(driver, ...SOME);
  expect((await toolkit.backgroundChanges()).at(-1)?.state).toBe("stopped");

  await driver.findElement(By.linkText("/home")).click();
  await iconSays(driver, ...NOTHING);

  const asked = shoko.arrived.length;
  await toolkit.stopBackground();
  await driver.get(PAGES.mal);
  await iconSays(driver, ...IT_IS);
  // What was asked a moment ago holds, also for a script that has just begun.
  expect(shoko.arrived).toHaveLength(asked);
});
