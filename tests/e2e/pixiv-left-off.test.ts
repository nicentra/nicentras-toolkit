// Where the owner left off in pixiv's feed of followed artists (#108), in a
// real Firefox on the stand-in pixiv: what was in the window alone is seen; a
// day later it is dimmed, marked and counted, also where pixiv draws the list
// anew, and on the next page without a load; and the preview says that the
// new works end as it goes on to that page.
import { By, Key, until } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { PIXIV_FEED_PATH, type PixivWork, pixivWorks } from "../../src/test/pixiv.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { contrastOf, inExtension } from "./pages.ts";
import {
  PIXIV,
  PIXIV_FILES,
  type PixivServer,
  signInToPixiv,
  standInPixivFiles,
  standInPixivServer,
} from "./pixiv.ts";

/** How many works a page of the feed has: five rows, of which the window shows some. */
const PAGE = 30;
const WORKS = pixivWorks(8_100, 2 * PAGE);
/** The works that came since: a page, and two. */
const NEWER = pixivWorks(8_100 + PAGE + 2, PAGE + 2);

const paged = (works: readonly PixivWork[]) =>
  Array.from({ length: Math.ceil(works.length / PAGE) }, (_, at) =>
    works.slice(at * PAGE, (at + 1) * PAGE),
  );

let toolkit: Toolkit;
let pixiv: PixivServer;

beforeAll(async () => {
  pixiv = standInPixivServer({ feed: paged(WORKS) });
  toolkit = await startFirefox({
    sites: {
      [PIXIV]: pixiv.listener,
      [PIXIV_FILES]: standInPixivFiles([...WORKS, ...NEWER]).answer,
    },
  });
  await signInToPixiv(toolkit);
});

afterAll(async () => {
  await toolkit?.quit();
});

const openFeed = async () => {
  await toolkit.driver.get(`https://${PIXIV}${PIXIV_FEED_PATH}`);
  await toolkit.driver.wait(until.elementLocated(By.css("html.pnx-ui")), 10_000);
};

/** What is kept of the feed, from a page of the extension, moved `days` back first. */
async function kept(days = 0): Promise<{ seen: number[]; visit: unknown }> {
  await toolkit.driver.get(toolkit.page("popup.html"));
  return inExtension(
    toolkit.driver,
    `const by = args[0] * 24 * 60 * 60 * 1000;
     const start = "pixivNhanced.feed.";
     const kept = Object.fromEntries(
       Object.entries(await browser.storage.local.get(null))
         .filter(([key]) => key.startsWith(start))
         .map(([key, value]) => [key, typeof value === "number" ? value - by : {
           began: value.began - by, last: value.last - by,
           before: value.before === null ? null : value.before - by,
         }]),
     );
     await browser.storage.local.set(kept);
     return {
       seen: Object.keys(kept).filter((key) => key.startsWith(start + "seen."))
         .map((key) => Number(key.split(".").at(-1))),
       visit: kept[start + "visit"],
     };`,
    days,
  );
}

type Shown = { old: number[]; mark: [number, string][]; count: string | null };

/** What the feed shows of it: the works as dimmed as they look, and the words as they are drawn. */
const shown = () =>
  toolkit.driver.executeScript<Shown>(
    `const items = [...document.querySelectorAll(".sc-item")];
     const id = (item) => Number(item.querySelector("a").href.split("/").at(-1));
     return {
       old: items.filter((item) => getComputedStyle(item.firstElementChild).opacity < 0.9).map(id),
       mark: items.map((item) => [id(item), getComputedStyle(item, "::after").content])
         .filter(([, words]) => words.includes("You were here")),
       count: document.querySelector(".sc-tabs .pnx-new")?.textContent ?? null,
     };`,
  );

async function shows(what: (now: Shown) => boolean, words: string): Promise<Shown> {
  let last: Shown | null = null;
  await toolkit.driver
    .wait(async () => what((last = await shown())), 10_000)
    .catch((error: unknown) => {
      throw new Error(`${words}: the feed shows ${JSON.stringify(last)}.`, {
        cause: error,
      });
    });
  return last as unknown as Shown;
}

it("has seen what was in the window, and shows it a day later, however pixiv draws the list", async () => {
  const { driver } = toolkit;
  await openFeed();
  const inWindow = await driver.executeScript<number[]>(
    `return [...document.querySelectorAll('[data-ga4-label="thumbnail_link"]')]
       .filter((link) => {
         const { top, height } = link.getBoundingClientRect();
         return top + height / 2 <= innerHeight;
       })
       .map((link) => Number(link.href.split("/").at(-1)));`,
  );
  // Some of the page, and not all of it.
  expect(inWindow.length).toBeGreaterThan(5);
  expect(inWindow.length).toBeLessThan(PAGE);
  await driver.sleep(1_500);
  expect(await shown()).toEqual({ old: [], mark: [], count: null });

  expect(new Set((await kept(1)).seen)).toEqual(new Set(inWindow));
  pixiv.feed = paged([...NEWER.slice(-2), ...WORKS]);
  await openFeed();
  const now = await shows(({ old }) => old.length > 0, "Nothing is dimmed");
  expect(now.old).toEqual(inWindow);
  expect(now.mark).toEqual([
    [8_100, expect.stringMatching(/^"You were here yesterday at \d\d:\d\d"$/)],
  ]);
  expect(now.count).toBe("2 new since yesterday");
  const count = await driver.findElement(By.css(".pnx-new"));
  expect(await contrastOf(driver, count)).toBeGreaterThanOrEqual(4.5);

  // A dimmed work is whole again under the pointer.
  const block = await driver.findElement(By.css(".sc-item:nth-child(3)"));
  await driver.actions().move({ origin: block }).perform();
  await shows(({ old }) => !old.includes(8_100), "The work under the pointer is dim");
  await driver
    .actions()
    .move({ origin: await driver.findElement(By.css(".sc-tabs")) })
    .perform();

  await driver.executeScript(
    `const list = document.querySelector(".sc-list ul");
     const anew = list.cloneNode(true);
     for (const item of anew.children)
       for (const name of item.getAttributeNames())
         if (name !== "class") item.removeAttribute(name);
     list.replaceWith(anew);`,
  );
  expect(
    await shows(({ old }) => old.length === inWindow.length, "The marks are gone"),
  ).toEqual(now);
});

it("counts on to the next page without a load, where the preview says that the new works end", async () => {
  const { driver } = toolkit;
  await kept(1);
  pixiv.feed = paged([...NEWER, ...WORKS]);
  // The two that came first were seen in the last test.
  await openFeed();
  await shows(
    ({ count }) => count === `More than ${PAGE} new`,
    "The count is not there",
  );
  await driver.executeScript("window.stayed = true;");

  const last = await driver.findElement(
    By.css('.sc-item:last-child [data-ga4-label="thumbnail_link"]'),
  );
  await driver.executeScript("arguments[0].scrollIntoView({ block: 'center' });", last);
  await driver.actions().move({ origin: last }).perform();
  await driver.wait(until.elementLocated(By.css(".pnx-lb.pnx-open")), 10_000);
  await driver.actions().sendKeys(Key.ARROW_RIGHT).perform();
  let there = "";
  await driver
    .wait(async () => {
      there = await driver.executeScript<string>(
        `return JSON.stringify({
           at: location.href,
           bar: document.querySelector(".pnx-lb.pnx-open .pnx-lb-bar")?.innerText,
           toasts: [...document.querySelectorAll(".pnx-toast")].map((each) => each.textContent),
         });`,
      );
      return there.includes("That was the last new work.");
    }, 10_000)
    .catch(async (error: unknown) => {
      throw new Error(
        `The preview did not say it: ${there}; the feed shows ${JSON.stringify(await shown())}`,
        { cause: error },
      );
    });

  const next = await shows(({ old }) => old.length > 0, "Nothing is dimmed");
  expect(next.mark.map(([id]) => id)).toEqual([8_102]);
  expect(next.count).toBe(`${PAGE} new since yesterday`);
  expect(await driver.executeScript("return window.stayed === true;")).toBe(true);
});
