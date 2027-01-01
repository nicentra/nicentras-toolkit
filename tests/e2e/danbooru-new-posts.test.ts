// What is new in the saved searches (#109), in a real Firefox: what comes
// into sight in the menu is Firefox's to say, and so is what another tab
// hears of.
import { By, until } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { POSTS } from "../../src/test/danbooru.ts";
import {
  DANBOORU,
  type DanbooruStandIn,
  openDanbooru,
  standInDanbooru,
} from "./danbooru.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { inExtension } from "./pages.ts";

let toolkit: Toolkit;
let danbooru: DanbooruStandIn;
/** What the stand-in waits for before it answers a count. */
let held: Promise<void> = Promise.resolve();

beforeAll(async () => {
  danbooru = standInDanbooru();
  // The second page's posts are numbered above the first's, as no real page's are.
  for (const id of [2001, 2002, 2003]) danbooru.api.posts.delete(id);
  toolkit = await startFirefox({
    sites: {
      [DANBOORU]: (request, response) => {
        if (request.url?.startsWith("/counts/"))
          void held.then(() => danbooru.answer(request, response));
        else danbooru.answer(request, response);
      },
    },
  });
});

afterAll(async () => {
  await toolkit?.quit();
});

/** Keep `values` from a page of the extension, in the current tab. */
async function keep(values: Record<string, unknown>) {
  await toolkit.driver.get(toolkit.page("popup.html"));
  await inExtension(
    toolkit.driver,
    "await browser.storage.local.clear(); await browser.storage.local.set(args[0]);",
    values,
  );
}

const PILL = By.css('.dbx-pill[aria-haspopup="menu"]:has(.dbx-new)');

/** The number on the menu's button; empty where there is none. */
const onPill = () => toolkit.driver.findElement(PILL).getText();

/** Each search of the open menu: what stands beside it, and where its line is. */
const lines = () =>
  toolkit.driver.executeScript<{ beside: string; top: number; height: number }[]>(
    `return [...document.querySelectorAll(".dbx-saved-list .dbx-menu-item")].map((item) => {
       const { top, height } = item.getBoundingClientRect();
       return { beside: item.querySelector(".dbx-menu-new").textContent, top, height };
     });`,
  );

it("says in the menu what is new, and takes it away in every tab once the search is opened", async () => {
  const { driver } = toolkit;
  const seen = { newest: 1003, opened: true, count: 0, at: 1 };
  await keep({
    "danbooruNhanced.savedSearches": [
      { name: "Scarves", query: "order:score red_scarf" },
      { name: "", query: "red_scarf" },
      { name: "Cats", query: "two_cats" },
    ],
    "danbooruNhanced.new.order:score red_scarf": seen,
    "danbooruNhanced.new.red_scarf": seen,
    "danbooruNhanced.new.two_cats": seen,
  });
  const post = POSTS.get(1001);
  if (!post) throw new Error("The stand-in has no post 1001.");
  danbooru.api.posts.set(3001, { ...post, id: 3001, tag_string_general: "red_scarf" });

  await openDanbooru(driver, "/posts/1002");
  const other = await driver.getWindowHandle();
  await driver.switchTo().newWindow("tab");
  const tab = await driver.getWindowHandle();
  await openDanbooru(driver, "/posts/1001");

  let letGo: () => void = () => undefined;
  held = new Promise((done) => {
    letGo = done;
  });
  await driver.findElement(PILL).click();
  const before = await lines();
  letGo();
  await driver.wait(
    async () =>
      JSON.stringify((await lines()).map(({ beside }) => beside)) ===
      JSON.stringify(["1 new", "1 new", "nothing new"]),
    10_000,
    "The menu did not say what is new.",
  );
  // No line moved or grew as its number came.
  expect(before.map(({ beside }) => beside)).toEqual(["", "", ""]);
  expect((await lines()).map(({ top, height }) => [top, height])).toEqual(
    before.map(({ top, height }) => [top, height]),
  );
  expect(await onPill()).toMatch(/2$/);

  await driver.switchTo().window(other);
  await driver.wait(
    async () => (await onPill()).endsWith("2"),
    5_000,
    "No number there.",
  );

  await driver.switchTo().window(tab);
  await driver.findElement(By.css('.dbx-saved-list a[title="red_scarf"]')).click();
  await driver.wait(until.elementLocated(By.id("post_3001")), 10_000);
  await driver.wait(until.elementLocated(PILL), 10_000);
  expect(await onPill()).toMatch(/1$/);

  await driver.switchTo().window(other);
  await driver.wait(
    async () => (await onPill()).endsWith("1"),
    5_000,
    "The other tab says still that the search has something new.",
  );
  await driver.findElement(PILL).click();
  expect((await lines()).map(({ beside }) => beside)).toEqual([
    "1 new",
    "nothing new",
    "nothing new",
  ]);
});

it("asks for what is in sight in the menu, and for what is scrolled into it, not for what lies between", async () => {
  const { driver } = toolkit;
  const searches = Array.from({ length: 60 }, (_, at) => `made_up_${at + 1}`);
  await keep({
    "danbooruNhanced.savedSearches": searches.map((query) => ({ name: "", query })),
  });
  await openDanbooru(driver, "/posts/1001");
  const from = danbooru.requests.length;
  const asked = () =>
    danbooru.requests
      .slice(from)
      .map(({ url }) => new URL(url, `https://${DANBOORU}`).searchParams.get("tags"));

  await driver.findElement(PILL).click();
  await driver.wait(() => asked().length >= 5, 10_000, "Nothing was asked.");
  await driver.executeScript(
    `const list = document.querySelector(".dbx-saved-list"); list.scrollTop = list.scrollHeight;`,
  );
  await driver.wait(
    () => asked().some((tags) => Number(tags?.slice("made_up_".length)) > 40),
    10_000,
    "What was scrolled into sight was not asked for.",
  );

  const numbers = asked().map((tags) => Number(tags?.slice("made_up_".length)));
  expect(numbers.slice(0, 5)).toEqual([1, 2, 3, 4, 5]);
  // A slow browser may ask for more of the top's before the list is scrolled,
  // but what was never in sight is not asked for.
  expect(numbers.filter((number) => number > 20 && number <= 40)).toEqual([]);
});
