// "Search on > Danbooru" in Firefox's own right-click menu (#100), on the
// stand-in Twitter: on a post's picture, in the timeline, in the picture view
// and in a quoted post, it opens the stand-in Danbooru's search for that post
// in a tab beside. Where the page cannot tell the post, it says so and opens
// nothing. The item is not there on an avatar or on another site, and is there
// after the background script was stopped.
import { By, until, type WebElement } from "selenium-webdriver";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { X_PICTURE, X_PICTURED } from "../../src/test/x.ts";
import { DANBOORU, type DanbooruStandIn, standInDanbooru } from "./danbooru.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { standInX, X, X_FILES, xFiles } from "./x.ts";

const ITEM = "Search on > Danbooru";

let toolkit: Toolkit;
let danbooru: DanbooruStandIn;
/** The tab the test began in. */
let first: string;

beforeAll(async () => {
  danbooru = standInDanbooru();
  toolkit = await startFirefox({
    sites: { [X]: standInX().answer, [X_FILES]: xFiles, [DANBOORU]: danbooru.answer },
  });
  first = await toolkit.driver.getWindowHandle();
});

afterEach(async () => {
  const { driver } = toolkit;
  await toolkit.closeMenu();
  for (const tab of await driver.getAllWindowHandles()) {
    if (tab === first) continue;
    await driver.switchTo().window(tab);
    await driver.close();
  }
  await driver.switchTo().window(first);
  danbooru.visited.length = 0;
});

afterAll(async () => {
  await toolkit?.quit();
});

/** Open a page of the stand-in Twitter, once the tool is there. */
async function onTwitter(path: string) {
  const { driver } = toolkit;
  await driver.get(`https://${X}${path}`);
  await driver.wait(until.elementLocated(By.css("button.tnx-share-button")), 10_000);
}

/** Open Firefox's menu on an element, and say how often it has the item. */
async function itemsOn(element: WebElement): Promise<number> {
  const { driver } = toolkit;
  await driver.executeScript(
    "arguments[0].scrollIntoView({ block: 'center' })",
    element,
  );
  await driver.actions().contextClick(element).perform();
  const items = await toolkit.menuItems();
  // "Search on" is an item of the menu itself, in no submenu of the extension's name.
  expect(items.filter((words) => words === "Search on")).toHaveLength(
    items.includes(ITEM) ? 1 : 0,
  );
  return items.filter((words) => words === ITEM).length;
}

const pictureOf = (post: { id: string }) =>
  toolkit.driver.findElement(By.css(`img[src*="/media/${post.id}"]`));

/** Choose the item, and see the search of the post `id` in a tab right beside. */
async function searches(id: string) {
  const { driver } = toolkit;
  const before = await toolkit.shownTabs();
  await toolkit.chooseFromMenu(ITEM);
  await driver.wait(
    () => danbooru.visited.length > 0,
    10_000,
    "Danbooru was not asked for a page.",
  );
  expect(danbooru.visited).toEqual([
    { path: "/posts", tags: `source:*/status/${id}*`, page: null },
  ]);
  const search = `https://${DANBOORU}/posts?tags=source%3A*%2Fstatus%2F${id}*`;
  // The new tab has its address once the page has begun to load.
  let tabs: string[] = [];
  await driver
    .wait(async () => (tabs = await toolkit.shownTabs()).includes(search), 10_000)
    .catch(() => undefined);
  expect(tabs).toEqual([before[0], search, ...before.slice(1)]);
}

it("searches for a picture's post in a tab beside, in front", async () => {
  const { driver } = toolkit;
  await onTwitter("/pictures");
  // A tab at the right, so that "beside" is not "at the end".
  await driver.switchTo().newWindow("tab");
  await driver.switchTo().window(first);

  expect(await itemsOn(await pictureOf(X_PICTURED.retweeted))).toBe(1);
  await searches(X_PICTURED.retweeted.id);

  expect(await driver.executeScript("return document.visibilityState")).toBe("hidden");
});

it("searches for the post whose picture the picture view shows, and a reply's by its own", async () => {
  const { post, replies } = X_PICTURE;
  await onTwitter(`/${post.user}/status/${post.id}/photo/1`);
  expect(await itemsOn(await pictureOf(replies[0]))).toBe(1);
  await searches(replies[0].id);

  danbooru.visited.length = 0;
  const [, beside] = await toolkit.driver.getAllWindowHandles();
  await toolkit.driver.switchTo().window(beside ?? "");
  await toolkit.driver.close();
  await toolkit.driver.switchTo().window(first);

  expect(await itemsOn(await pictureOf(post))).toBe(1);
  await searches(post.id);
});

it("says so where a quoted post's picture names no post, and opens nothing", async () => {
  const { driver } = toolkit;
  await onTwitter("/pictures");
  const quoted = await pictureOf(X_PICTURED.quotingAlone.quotes);

  expect(await itemsOn(quoted)).toBe(1);
  await toolkit.chooseFromMenu(ITEM);

  const toast = await driver.wait(until.elementLocated(By.css(".tnx-toast")), 10_000);
  expect(await toast.getAttribute("textContent")).toBe(
    "Could not tell which post this picture is from.",
  );
  expect(await toolkit.shownTabs()).toHaveLength(1);
  expect(danbooru.visited).toEqual([]);
});

it("is there on a video whose address Firefox does not give, and finds its post", async () => {
  const { driver } = toolkit;
  await onTwitter("/pictures");
  // As Twitter streams one: from a `MediaSource`.
  const video = await driver.executeScript<WebElement>(
    `const video = document.createElement("video");
     video.style.cssText = "display: block; width: 200px; height: 100px";
     video.src = URL.createObjectURL(new MediaSource());
     document.querySelector('[data-stand-in-id="' + arguments[0] + '"] [data-testid="tweetText"]').after(video);
     return video;`,
    X_PICTURED.own.id,
  );

  expect(await itemsOn(video)).toBe(1);
  await searches(X_PICTURED.own.id);
});

it("is not there on an avatar, nor on a picture of another site", async () => {
  const { driver } = toolkit;
  await onTwitter("/pictures");
  expect(await itemsOn(await driver.findElement(By.css(".stand-in-avatar img")))).toBe(
    0,
  );
  await toolkit.closeMenu();

  await driver.get(`https://${DANBOORU}/posts`);
  const picture = await driver.executeScript<WebElement>(
    `const img = document.createElement("img");
     img.src = "https://${X_FILES}/media/other.png";
     img.style.cssText = "width: 100px; height: 100px";
     document.body.prepend(img);
     return img;`,
  );
  expect(await itemsOn(picture)).toBe(0);
});

it("is there after the background script was stopped, and wakes it", async () => {
  await onTwitter("/pictures");
  await toolkit.stopBackground();
  expect((await toolkit.backgroundChanges()).at(-1)?.state).toBe("stopped");

  expect(await itemsOn(await pictureOf(X_PICTURED.alone))).toBe(1);
  await searches(X_PICTURED.alone.id);
});
