// The text of a picture in Danbooru nHanced's preview (#111), in a real
// Firefox: its notes by R, where Danbooru has them, and its artist's words.
import { By, Key, until, type WebDriver, type WebElement } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { COMMENTARY, notesOn } from "../../src/test/danbooru.ts";
import {
  CDN,
  DANBOORU,
  type DanbooruStandIn,
  openDanbooru,
  standInCdn,
  standInDanbooru,
} from "./danbooru.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { contrastOf } from "./pages.ts";

let toolkit: Toolkit;
let danbooru: DanbooruStandIn;

beforeAll(async () => {
  danbooru = standInDanbooru();
  toolkit = await startFirefox({
    sites: { [DANBOORU]: danbooru.answer, [CDN]: standInCdn().answer },
  });
});

afterAll(async () => {
  await toolkit?.quit();
});

const OPEN = ".dbx-lb.dbx-open ";
const IMAGE = By.css(`${OPEN}img.dbx-lb-media`);
const PLACE = By.css(`${OPEN}.dbx-lb-notes:not([hidden]) .dbx-lb-note`);
const WORDS = By.css(
  `${OPEN}.dbx-lb-notes:not([hidden]) .dbx-lb-note-words:not([hidden])`,
);
const PANEL = By.css(`${OPEN}.dbx-lb-words:not([hidden])`);

const press = (driver: WebDriver, key: string) =>
  driver.actions().sendKeys(key).perform();
const texts = (elements: WebElement[]) =>
  Promise.all(elements.map((element) => element.getText()));

/** Open the preview at a post, and wait for its picture. */
async function preview(driver: WebDriver, id = 1001) {
  await openDanbooru(driver, "/posts?tags=red_scarf");
  const link = await driver.findElement(By.css(`#post_${id} a.post-preview-link`));
  // A pointer that is there already would not move, and so open nothing.
  await driver.actions().move({ x: 1, y: 1 }).move({ origin: link }).perform();
  await driver.wait(until.elementLocated(IMAGE), 10_000, "The preview did not open.");
}

const shows = (driver: WebDriver, places: number) =>
  driver.wait(
    async () => (await driver.findElements(PLACE)).length === places,
    10_000,
    `The preview does not mark ${places} places.`,
  );

/** Where the first place is on the picture, in the original's own pixels. */
async function firstPlace(driver: WebDriver, width: number) {
  const picture = await driver.findElement(IMAGE).getRect();
  const place = await driver.findElement(PLACE).getRect();
  const scale = width / picture.width;
  return {
    shown: picture.width,
    x: (place.x - picture.x) * scale,
    y: (place.y - picture.y) * scale,
    width: place.width * scale,
    height: place.height * scale,
  };
}

it("lays the notes where Danbooru has them by R, and stays so for the next post and the next opening", async () => {
  const { driver, refused } = toolkit;
  const notes = notesOn(2, 1200, 1600);
  const [note] = notes as [(typeof notes)[number]];
  note.body +=
    '<img src="https://elsewhere.example/x.png" onerror="document.title = 1">';
  Object.assign(danbooru.api.posts.get(1001) ?? {}, {
    notes,
    artist_commentary: COMMENTARY,
  });
  Object.assign(danbooru.api.posts.get(1002) ?? {}, { notes: notesOn(3, 1600, 1200) });
  await preview(driver);
  const button = await driver.wait(
    until.elementLocated(By.css(`${OPEN}.dbx-lb-text-btn:not([hidden])`)),
    10_000,
    "There is no button for the text.",
  );
  expect(await driver.findElements(PLACE)).toHaveLength(0);

  await press(driver, "r");
  await shows(driver, 2);
  expect(await button.getAttribute("aria-pressed")).toBe("true");
  expect(await texts(await driver.findElements(WORDS))).toEqual([
    "The boat leaves at six. We still have time.",
    "You said that yesterday too.",
  ]);
  const panel = await driver.findElement(PANEL);
  expect(await panel.getText()).toContain("At the harbour");
  const link = await panel.findElement(By.css("a"));
  expect(await contrastOf(driver, link)).toBeGreaterThanOrEqual(4.5);
  const heading = await panel.findElement(By.css(".dbx-lb-commentary h3"));
  expect(await contrastOf(driver, heading)).toBeGreaterThanOrEqual(4.5);
  // Nothing of a note is loaded.
  expect(refused.filter((host) => host.includes("elsewhere"))).toEqual([]);

  // On the picture where the note's own numbers say, also in another window.
  const near = async () => {
    const at = await firstPlace(driver, 1200);
    for (const side of ["x", "y", "width", "height"] as const)
      expect(Math.abs(at[side] - note[side])).toBeLessThan(6);
    return at.shown;
  };
  const before = await near();
  const { width, height } = await driver.manage().window().getRect();
  await driver
    .manage()
    .window()
    .setRect({ width, height: height - 250 });
  await driver.wait(
    async () => (await driver.findElement(IMAGE).getRect()).width < before - 50,
    10_000,
    "The picture did not follow the window.",
  );
  await near();
  await driver.manage().window().setRect({ width, height });

  await press(driver, "d");
  await shows(driver, 3);
  await preview(driver);
  await shows(driver, 2);
  await press(driver, "r");
  await shows(driver, 0);
});

it("numbers many notes, whose words are all in the panel, and at the place under the pointer", async () => {
  const { driver } = toolkit;
  Object.assign(danbooru.api.posts.get(1001) ?? {}, { notes: notesOn(30, 1200, 1600) });
  await preview(driver);
  await press(driver, "r");
  await shows(driver, 30);

  const panel = await driver.findElement(PANEL);
  expect(await panel.findElements(By.css("li"))).toHaveLength(30);
  expect(
    await driver.executeScript<boolean>(
      "return arguments[0].scrollHeight <= arguments[0].clientHeight",
      panel,
    ),
  ).toBe(true);
  const picture = await driver.findElement(IMAGE).getRect();
  const beside = await panel.getRect();
  expect(beside.x).toBeGreaterThanOrEqual(picture.x + picture.width);
  expect(await driver.findElements(WORDS)).toHaveLength(0);

  const third = (await driver.findElements(PLACE))[2] as WebElement;
  await driver.actions().move({ origin: third }).perform();
  await driver.wait(until.elementLocated(WORDS), 10_000, "The place says nothing.");
  expect(await texts(await driver.findElements(WORDS))).toEqual(["Whoa..."]);
  // The picture under the place has the pointer, and the preview its keys.
  const { x, y, width, height } = await third.getRect();
  expect(
    await driver.executeScript<string>(
      "return document.elementFromPoint(arguments[0], arguments[1]).localName",
      x + width / 2,
      y + height / 2,
    ),
  ).toBe("img");
  await driver.actions().click().perform();
  await press(driver, Key.ARROW_RIGHT);
  await shows(driver, 3);
});
