// Danbooru nHanced's preview in a real Firefox, on the stand-in Danbooru and
// its CDN: opened by hovering, from page to page, voting and favouriting as
// the site's own page does, and the sound kept wherever it is changed.
import { By, Key, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CDN,
  type CdnStandIn,
  DANBOORU,
  type DanbooruStandIn,
  openDanbooru,
  standInCdn,
  standInDanbooru,
} from "./danbooru.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { contrastOf, inExtension } from "./pages.ts";

const ORIGIN = `https://${DANBOORU}`;

let toolkit: Toolkit;
let danbooru: DanbooruStandIn;
let cdn: CdnStandIn;

beforeAll(async () => {
  danbooru = standInDanbooru();
  cdn = standInCdn();
  toolkit = await startFirefox({
    sites: { [DANBOORU]: danbooru.answer, [CDN]: cdn.answer },
    // A video plays with sound without a click first, as on a site the owner
    // let do so: what the sound does is the test's, not Firefox's blocking.
    preferences: { "media.autoplay.default": 0 },
  });
});

afterAll(async () => {
  await toolkit?.quit();
});

/** Rest the pointer on a thumbnail of the list. */
async function hover(driver: WebDriver, id: number) {
  const link = await driver.findElement(By.css(`#post_${id} a.post-preview-link`));
  await driver.actions().move({ origin: link }).perform();
}

/** The post the preview shows, where it is open. */
const shownPost = (driver: WebDriver) =>
  driver.executeScript<string | null>(
    `return document.querySelector(".dbx-lb.dbx-open .dbx-lb-media")?.dataset.postId ?? null`,
  );

async function shows(driver: WebDriver, id: number) {
  let shown: string | null = null;
  await driver
    .wait(async () => {
      shown = await shownPost(driver);
      return shown === String(id);
    }, 10_000)
    .catch(() => {
      throw new Error(`The preview shows ${shown ?? "nothing"}, not post ${id}.`);
    });
}

const press = (driver: WebDriver, key: string) =>
  driver.actions().sendKeys(key).perform();

/** Keep one of the tool's settings, as the options page would. */
async function setting(driver: WebDriver, name: string, value: unknown) {
  const tab = await driver.getWindowHandle();
  await driver.switchTo().newWindow("tab");
  await driver.get(toolkit.page("options.html"));
  await inExtension(
    driver,
    "await browser.storage.local.set({ [args[0]]: args[1] });",
    `danbooruNhanced.${name}`,
    value,
  );
  await driver.close();
  await driver.switchTo().window(tab);
}

it("opens on hovering after the delay, goes on with →, closes with Esc", async () => {
  const { driver } = toolkit;
  await setting(driver, "imageQuality", "original");
  await openDanbooru(driver, "/posts?tags=red_scarf");

  const hovered = Date.now();
  await hover(driver, 1001);
  expect(await shownPost(driver)).toBeNull();
  await shows(driver, 1001);
  // The default delay is a second.
  expect(Date.now() - hovered).toBeGreaterThanOrEqual(1000);
  // The picture is the original, as the setting says. Firefox asks the CDN for
  // it as the post is shown, which a busy machine takes a moment for: going
  // on at once may leave it unasked (it did in CI, with the test files run side
  // by side).
  await driver.wait(
    () => cdn.asked.includes("/original/10/01/post1001.png"),
    10_000,
    `The CDN was asked for ${JSON.stringify(cdn.asked)}`,
  );

  await press(driver, Key.ARROW_RIGHT);
  await shows(driver, 1002);
  await press(driver, Key.ESCAPE);
  await driver.wait(
    async () => (await driver.findElements(By.css(".dbx-lb.dbx-open"))).length === 0,
    10_000,
    "Esc did not close the preview.",
  );

  // The page's posts were read in one batch, the shown one first, with the
  // page's session; and the sample was never asked for.
  const batch = danbooru.requests.find(
    (request) =>
      new URL(request.url, ORIGIN).searchParams.get("tags") === "id:1001,1002,1003",
  );
  expect(batch).toMatchObject({ method: "GET", session: "right", status: 200 });
  expect(cdn.asked).not.toContain("/sample/10/01/sample-post1001.png");
});

it("goes on to the next page at the end of one, and opens there at its first post", async () => {
  const { driver } = toolkit;
  await openDanbooru(driver, "/posts?tags=red_scarf");

  await hover(driver, 1003);
  await shows(driver, 1003);
  await press(driver, Key.ARROW_RIGHT);

  await driver.wait(until.urlContains("page=2"), 10_000, "Page 2 was not loaded.");
  await shows(driver, 2001);
  expect(danbooru.visited.at(-1)).toEqual({
    path: "/posts",
    tags: "red_scarf",
    page: "2",
  });
});

it("favourites with F and votes with W, as Danbooru takes a write of its own page", async () => {
  const { driver } = toolkit;
  await openDanbooru(driver, "/posts?tags=red_scarf");
  await hover(driver, 1002);
  await shows(driver, 1002);
  const before = danbooru.requests.length;

  await press(driver, "f");
  await press(driver, "w");

  await driver.wait(
    () => danbooru.api.favorites.has(1002) && danbooru.api.votes.get(1002) === 1,
    10_000,
    `Danbooru did not take the favourite and the vote: ${JSON.stringify(danbooru.requests.slice(before))}`,
  );
  // The content script's own fetch: the session's cookie, the page's token,
  // and the site's own origin, which Firefox counts as the site's request.
  const as = { session: "right", token: "right", origin: ORIGIN, site: "same-origin" };
  expect(
    danbooru.requests.slice(before).filter(({ method }) => method !== "GET"),
  ).toEqual([
    { method: "POST", url: "/favorites.json?post_id=1002", status: 201, ...as },
    { method: "POST", url: "/posts/1002/votes.json?score=1", status: 201, ...as },
  ]);
  await driver.wait(
    until.elementLocated(By.css('.dbx-lb-fav[aria-pressed="true"]')),
    10_000,
  );
  await driver.wait(
    until.elementLocated(By.css('.dbx-lb-up[aria-pressed="true"]')),
    10_000,
  );
});

it("keeps the sound the bar's toggle and M set, which the options page shows", async () => {
  const { driver } = toolkit;
  await openDanbooru(driver, "/posts?tags=red_scarf");
  const danbooruTab = await driver.getWindowHandle();
  const toggle = () => driver.findElement(By.css('.dbx-toggle[title*="with sound"]'));
  const sounding = async () => (await toggle().getAttribute("aria-pressed")) === "true";
  const video = () =>
    driver.executeScript<{ muted: boolean; playing: boolean } | null>(
      `const video = document.querySelector(".dbx-lb.dbx-open video.dbx-lb-media");
       return video && { muted: video.muted, playing: !video.paused && video.readyState >= 2 };`,
    );

  expect(await sounding()).toBe(false);
  await toggle().click();
  await driver.wait(sounding, 10_000, "The toggle did not turn the sound on.");

  await hover(driver, 1003);
  await shows(driver, 1003);
  await driver.wait(
    async () => (await video())?.playing === true,
    10_000,
    "The video does not play.",
  );
  expect(await video()).toEqual({ muted: false, playing: true });

  await press(driver, "m");
  await driver.wait(async () => !(await sounding()), 10_000, "M did not mute it.");
  expect((await video())?.muted).toBe(true);
  await press(driver, "m");
  await driver.wait(sounding, 10_000, "M did not turn the sound on again.");
  await press(driver, Key.ESCAPE);

  await driver.switchTo().newWindow("tab");
  await driver.get(toolkit.page("options.html#danbooru-nhanced"));
  const sound = await driver.wait(
    until.elementLocated(
      By.xpath(
        "//div[@role='group'][.//label[normalize-space()='Play with sound']]//*[@role='switch']",
      ),
    ),
    10_000,
  );
  expect(await sound.getAttribute("aria-checked")).toBe("true");
  await sound.click();

  await driver.switchTo().window(danbooruTab);
  await driver.wait(
    async () => !(await sounding()),
    10_000,
    "The open page did not hear of the options page's change.",
  );
});

describe("in Danbooru's light theme", () => {
  beforeAll(() => {
    danbooru.theme = "light";
  });
  afterAll(() => {
    danbooru.theme = "dark";
  });

  it("writes a toggle that is off as readably as one that is on", async () => {
    const { driver } = toolkit;
    await openDanbooru(driver, "/posts?tags=red_scarf");

    const off = await driver.findElements(By.css('.dbx-toggle[aria-pressed="false"]'));
    expect(off).toHaveLength(1);
    for (const toggle of off)
      expect(await contrastOf(driver, toggle)).toBeGreaterThanOrEqual(4.5);
  });

  it("shows the focus on each link of the preview's bar, as on its buttons", async () => {
    const { driver } = toolkit;
    await openDanbooru(driver, "/posts?tags=red_scarf");
    await hover(driver, 1002);
    await shows(driver, 1002);

    // Through the whole bar by Tab, and what is focused at each step.
    const focused: { what: string; ring: string }[] = [];
    for (let at = 0; at < 20; at += 1) {
      await press(driver, Key.TAB);
      const now = await driver.executeScript<(typeof focused)[number] | null>(
        `const at = document.activeElement;
         if (!at?.closest(".dbx-lb-bar")) return null;
         const { outlineStyle, outlineWidth } = getComputedStyle(at);
         return {
           what: at.tagName + " " + (at.title || at.textContent),
           ring: outlineStyle + " " + outlineWidth,
         };`,
      );
      if (now && !focused.some(({ what }) => what === now.what)) focused.push(now);
    }

    const links = focused.filter(({ what }) => what.startsWith("A "));
    // The artist, the post's page and the source.
    expect(links).toHaveLength(3);
    expect(focused.length).toBeGreaterThan(links.length);
    expect(focused.filter(({ ring }) => ring !== "solid 2px")).toEqual([]);
  });

  it("says what went wrong over the preview in the preview's colours, not the page's", async () => {
    const { driver } = toolkit;
    await openDanbooru(driver, "/posts?tags=red_scarf");
    // Another thumbnail than the last test's, which the pointer rests on still.
    await hover(driver, 1001);
    await shows(driver, 1001);
    // The session is gone, so Danbooru refuses the vote.
    await driver.manage().deleteAllCookies();

    await press(driver, "w");

    const toast = await driver.wait(
      until.elementLocated(By.css(".dbx-toast-error.dbx-show")),
      10_000,
    );
    expect(await contrastOf(driver, toast)).toBeGreaterThanOrEqual(4.5);
    // Dark, as the preview is, and with an edge that tells it from what went well.
    expect(
      await driver.executeScript(
        `const { backgroundColor, borderTopColor } = getComputedStyle(arguments[0]);
         return { backgroundColor, borderTopColor };`,
        toast,
      ),
    ).toEqual({
      backgroundColor: "rgb(68, 24, 26)",
      borderTopColor: "rgb(255, 90, 91)",
    });
  });
});
