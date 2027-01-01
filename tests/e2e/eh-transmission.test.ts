// A gallery's torrent sent to Transmission (#48): from its button on the
// stand-in torrents page, downloaded from the stand-in tracker with the
// browser's cookies, added to a stand-in Transmission and renamed to the
// gallery's title; the options page's test of the connection, also of a
// Transmission on another machine, over plain HTTP; and a sending
// that Transmission answers late, which Firefox would cut off where the
// background script were not kept awake (#7). And the same sending from the
// search's list and from the pop-up of a gallery's torrents (#104). The background script's idle
// time is short here, so that every test also shows it kept awake.
import { By, Key, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  addressOf,
  GALLERY,
  LIST_VIEWS,
  SINGLE,
  TORRENTS,
  torrentFile,
  UPDATED,
} from "../../src/test/e-hentai.ts";
import {
  type EHentaiStandIn,
  EHENTAI,
  EXHENTAI,
  standInEHentai,
  TRACKER,
  TRACKER_COOKIE,
} from "./e-hentai.ts";
import { type BackgroundChange, startFirefox, type Toolkit } from "./firefox.ts";
import { button, field, inExtension, type, whatIsThere } from "./pages.ts";
import { standInTransmission, type TransmissionServer } from "./stand-ins.ts";

const IDLE = 3_000;
/** Longer than two idle times, so that no one reset of the timer covers it. */
const LATE = 8_000;
const USERNAME = "the owner";
const PASSWORD = "a made up password";
const FOLDER = "/downloads/galleries";
/** Where the older one is as well: over plain HTTP, and not on this machine. */
const AT_HOME = "http://nas.example:9091";
const TORRENTS_PAGE = `https://${EHENTAI}/gallerytorrents.php?gid=${GALLERY.gid}&t=${GALLERY.token}`;

let toolkit: Toolkit;
let ehentai: EHentaiStandIn;
/** A Transmission 4.1, which speaks JSON-RPC 2.0, behind a user name and a password. */
let transmission: TransmissionServer;
/** A Transmission 4.0, which speaks the old protocol. */
let older: TransmissionServer;
/** A Transmission for what is sent from ExHentai, which has none of E-Hentai's. */
let another: TransmissionServer;
/** A Transmission that takes its time to add a torrent. */
let slow: TransmissionServer;

beforeAll(async () => {
  ehentai = standInEHentai();
  transmission = await standInTransmission({ username: USERNAME, password: PASSWORD });
  older = await standInTransmission({
    rpcVersion: "5.4.0",
    version: "4.0.6 (stand-in)",
  });
  another = await standInTransmission();
  slow = await standInTransmission({ addAfter: LATE });
  toolkit = await startFirefox({
    sites: { ...ehentai.sites, [AT_HOME]: older.answer },
    preferences: { "extensions.background.idle.timeout": IDLE },
  });
  // The owner is signed in to the tracker and to ExHentai, outside containers.
  const { driver } = toolkit;
  await driver.get(toolkit.page("options.html"));
  for (const host of [TRACKER, EXHENTAI])
    await inExtension(
      driver,
      `await browser.cookies.set({
         url: "https://" + args[2] + "/", name: args[0], value: args[1],
         secure: true, storeId: "firefox-default",
       });`,
      TRACKER_COOKIE.name,
      TRACKER_COOKIE.value,
      host,
    );
});

afterAll(async () => {
  await toolkit?.quit();
  await Promise.all(
    [transmission, older, another, slow].map((server) => server?.close()),
  );
});

/** The name the torrent is given in Transmission: the Japanese title, the gallery and the extension. */
const TARGET = `[スタンドイン・サークル (架空の作家)] テストの画廊： ＂第1／2部＂ & その他？ ★' [GID ${GALLERY.gid} GT ${GALLERY.token}].zip`;

/** Open the options page and set Transmission's settings there, each field left as the owner leaves it. */
async function setTransmission(
  driver: WebDriver,
  values: { address: string; username?: string; password?: string; folder?: string },
) {
  await driver.get(toolkit.page("options.html#eh-nhanced"));
  await driver.wait(
    until.elementLocated(By.xpath("//label[normalize-space()='RPC address']")),
    10_000,
  );
  const fields: [string, string][] = [
    ["RPC address", values.address],
    ["User name", values.username ?? ""],
    ["Password", values.password ?? ""],
    ["Download folder", values.folder ?? ""],
  ];
  for (const [label, value] of fields) {
    await type(driver, field(driver, label), value);
    // Kept on leaving the field.
    await (await field(driver, label)).sendKeys(Key.TAB);
  }
  await driver.wait(
    async () => {
      const kept = await inExtension<Record<string, unknown>>(
        driver,
        `return (await browser.storage.local.get("ehNhanced.transmission"))["ehNhanced.transmission"] ?? {};`,
      );
      return kept.url === values.address && kept.downloadDir === (values.folder ?? "");
    },
    10_000,
    "The options page did not keep Transmission's settings.",
  );
}

/** Click the button of the torrent `at` on the torrents page, and wait for what came of it. */
async function sendFromPage(driver: WebDriver, at: number): Promise<string> {
  await driver.get(TORRENTS_PAGE);
  const buttons = await driver.wait(
    async () => {
      const found = await driver.findElements(By.css("input.nexh-tr-btn"));
      return found.length === TORRENTS.length ? found : null;
    },
    10_000,
    "The torrents' buttons were not drawn.",
  );
  await buttons?.[at]?.click();
  const line = (await driver.findElements(By.css(".nexh-tr-status")))[at];
  let said = "";
  await driver
    .wait(async () => {
      said = (await line?.getText()) ?? "";
      return /^(Added as|Already in|Not sent|The |Could|Torrent|Transmission)/.test(
        said,
      );
    }, LATE + 15_000)
    .catch(() => {
      throw new Error(`The line under the torrent says "${said}".`);
    });
  return said;
}

it("sends a gallery's torrent from its button to Transmission, into the folder set on the options page, renamed to the gallery's title", async () => {
  const { driver } = toolkit;
  await setTransmission(driver, {
    address: transmission.rpc,
    username: USERNAME,
    password: PASSWORD,
    folder: FOLDER,
  });

  const said = await sendFromPage(driver, 0);

  if (said !== `Added as "${TARGET}".`)
    throw new Error(
      `The line says "${said}"; ${await whatIsThere(driver, "ehtracker.org")}`,
    );
  // Downloaded with the browser's cookies of the tracker.
  expect(ehentai.downloads).toEqual([
    { host: TRACKER, path: expect.stringMatching(/\.torrent$/), signedIn: true },
  ]);
  const [torrent] = TORRENTS;
  expect(transmission.added).toEqual([
    {
      metainfo: Buffer.from(torrentFile(torrent.name)).toString("base64"),
      downloadDir: FOLDER,
    },
  ]);
  expect(transmission.renamed).toEqual([
    { ids: [1], path: torrent.name, name: TARGET },
  ]);
  // JSON-RPC 2.0, signed in, after the session id's 409.
  expect(
    transmission.arrived.every(
      (arrival) => arrival.authorization === `Basic ${btoa(`${USERNAME}:${PASSWORD}`)}`,
    ),
  ).toBe(true);
  expect(JSON.parse(transmission.arrived.at(-1)?.body ?? "{}")).toMatchObject({
    jsonrpc: "2.0",
    method: "torrent_rename_path",
  });
});

it.each([
  ["on this machine", () => older.rpc],
  // Firefox's own policy for an extension makes https:// of such an address.
  ["at an http:// address of another machine", () => `${AT_HOME}/transmission/rpc`],
])(
  "says the version and the protocol of a Transmission %s on the options page's test of the connection",
  async (_, address) => {
    const { driver } = toolkit;
    await setTransmission(driver, { address: address() });

    await button(driver, "Test connection").click();

    const said = await driver.wait(
      until.elementLocated(
        By.xpath("//span[starts-with(normalize-space(), 'Connected to Transmission')]"),
      ),
      10_000,
    );
    expect(await said.getText()).toBe(
      "Connected to Transmission 4.0.6 (stand-in) (legacy RPC).",
    );
  },
);

/** Have the extension send to `server` from now on. */
async function sendTo(driver: WebDriver, server: TransmissionServer) {
  await driver.get(toolkit.page("options.html"));
  await inExtension(
    driver,
    `await browser.storage.local.set({ "ehNhanced.transmission": { url: args[0] } });`,
    server.rpc,
  );
}

/** The button that sends what is called `what`, in the list or in the pop-up. */
const sendButton = (driver: WebDriver, what: string) =>
  driver.wait(
    until.elementLocated(
      By.css(`.nexh-send[aria-label="Send ${what} to Transmission"]`),
    ),
    10_000,
  );

/** Wait until `place` says what came of a sending, and say it. */
async function endIn(driver: WebDriver, place: string): Promise<string> {
  const ended = await driver.wait(
    until.elementLocated(By.css(`${place} .nexh-tr-status:is(.done, .error)`)),
    20_000,
  );
  return ended.getText();
}

/** The window's pop-up of a gallery's torrents, once it has them. */
const picker = (driver: WebDriver) =>
  driver.wait(until.elementLocated(By.css("dialog#nexh_torrents[open] li")), 10_000);

/** How often the site was asked for a gallery's torrents. */
const torrentsAsked = () =>
  ehentai.visited.filter(({ path }) => path === "/gallerytorrents.php").length;

it("sends a gallery's one torrent from the search's list on a click, and no row moves for what it says", async () => {
  const { driver } = toolkit;
  await sendTo(driver, older);
  const before = torrentsAsked();
  await driver.get(`https://${EHENTAI}/`);
  const button = await sendButton(driver, SINGLE.title);
  const places = () =>
    driver.executeScript<number[]>(
      "return [...document.querySelectorAll('.itg tr')].map((row) => row.getBoundingClientRect().top);",
    );
  const rows = await places();
  expect(torrentsAsked()).toBe(before);

  await button.click();

  expect(await endIn(driver, ".nexh-row-status")).toBe(
    `Added as "${SINGLE.title} [GID ${SINGLE.gid} GT ${SINGLE.token}].zip".`,
  );
  expect(await places()).toEqual(rows);
  expect(torrentsAsked()).toBe(before + 1);
  expect(older.added.at(-1)?.metainfo).toBe(
    Buffer.from(torrentFile(SINGLE.torrents[0].name)).toString("base64"),
  );
});

it("sends a torrent that ExHentai serves itself, signed in there, from its list", async () => {
  const { driver } = toolkit;
  await sendTo(driver, another);
  await driver.get(`https://${EXHENTAI}/?inline_set=dm_t`);

  await (await sendButton(driver, SINGLE.title)).click();

  expect(await endIn(driver, ".nexh-row-status")).toBe(
    `Added as "${SINGLE.title} [GID ${SINGLE.gid} GT ${SINGLE.token}].zip".`,
  );
  const [torrent] = SINGLE.torrents;
  expect(ehentai.downloads.at(-1)).toEqual({
    host: EXHENTAI,
    path: new URL(addressOf(torrent, EXHENTAI)).pathname,
    signedIn: true,
  });
  expect(another.added.at(-1)?.metainfo).toBe(
    Buffer.from(torrentFile(torrent.name)).toString("base64"),
  );
});

/**
 * What another script may put into the box of the site's arrow, as the owner's
 * does with the language's flag (#130): right of the arrow, in a box made as
 * wide as the two, whose lines are centred.
 */
const ADD_FLAGS = `
  for (const box of document.querySelectorAll(".itg .gldown")) {
    box.setAttribute("style", "width: 36px; text-align: center; white-space: normal; display: block;");
    const flag = document.createElement("div");
    flag.className = "foreign-flag";
    flag.setAttribute("style", "display: inline-block; width: 16px; height: 11px; margin-left: 5px; background: #c00;");
    box.firstElementChild.after(flag);
  }`;

it.each([
  ["as the site draws the row", "", LIST_VIEWS],
  // In Minimal there is no room for the two, but in the row's only line.
  [
    "with another script's flag right of the arrow",
    ADD_FLAGS,
    LIST_VIEWS.filter((view) => !["m", "p"].includes(view)),
  ],
] as const)(
  "has the button by the site's arrow, over nothing of the row, %s",
  async (_, script, views) => {
    const { driver } = toolkit;
    await driver.get(toolkit.page("options.html"));
    // With the mark that a gallery has once it was sent.
    await inExtension(
      driver,
      "await browser.storage.local.set({ [args[0]]: { at: Date.now() } });",
      `ehNhanced.sent.${UPDATED.gid}`,
    );
    for (const view of views) {
      await driver.get(`https://${EXHENTAI}/?inline_set=dm_${view}`);
      await sendButton(driver, UPDATED.title);
      await driver.wait(until.elementLocated(By.css(".nexh-mark")), 10_000);
      await driver.executeScript(script);
      const buttons = await driver.executeScript<
        { by: boolean; inRow: boolean; over: string[] }[]
      >(
        `return [...document.querySelectorAll(".itg .nexh-send")].map((button) => {
         const box = button.getBoundingClientRect();
         const meets = (other) =>
           other.left < box.right && box.left < other.right &&
           other.top < box.bottom && box.top < other.bottom;
         const words = document.createRange();
         const row = button.closest("tr, .gl1t");
         const around = row.getBoundingClientRect();
         const arrow = button.closest(".gldown").querySelector("a img").getBoundingClientRect();
         const said = row.querySelectorAll(".glink, .gt, .gtl, .ir, .cs, .cn, [id^='posted_'], .gldown img, .foreign-flag, .nexh-mark, a[href*='/uploader/']");
         return {
           by: Math.max(box.left - arrow.right, arrow.left - box.right, box.top - arrow.bottom, arrow.top - box.bottom) < 10,
           inRow: box.left >= around.left && box.right <= around.right && box.top >= around.top && box.bottom <= around.bottom,
           over: [...said].filter((one) => {
             words.selectNodeContents(one);
             return [...words.getClientRects(), ...(one.firstChild ? [] : [one.getBoundingClientRect()])].some(meets);
           }).map((one) => one.className + " " + one.textContent),
         };
       });`,
      );
      // The view is said with what is wrong in it.
      expect({ view, drawn: buttons.length > 1 }).toEqual({ view, drawn: true });
      for (const found of buttons)
        expect({ view, ...found }).toEqual({ view, by: true, inRow: true, over: [] });
    }
  },
);

it("asks in the pop-up of a list where an outdated torrent stands beside the one newer, and sends that one, which has its first version's number", async () => {
  const { driver } = toolkit;
  await sendTo(driver, older);
  await driver.get(`https://${EXHENTAI}/?inline_set=dm_t`);
  const sent = older.added.length;

  await (await sendButton(driver, UPDATED.title)).click();

  await picker(driver);
  expect(older.added).toHaveLength(sent);
  const [torrent] = UPDATED.torrents;
  await (await sendButton(driver, torrent.name)).click();
  expect(await endIn(driver, "#nexh_torrents")).toBe(
    `Added as "${UPDATED.title} [GID ${UPDATED.gid} GT ${UPDATED.token}].zip".`,
  );
  expect(older.added.at(-1)?.metainfo).toBe(
    Buffer.from(torrentFile(torrent.name)).toString("base64"),
  );
});

it("asks in a pop-up which of a gallery's torrents to send, and gives the focus back to the list", async () => {
  const { driver } = toolkit;
  await sendTo(driver, older);
  await driver.get(`https://${EHENTAI}/`);
  const inList = await sendButton(driver, GALLERY.title);
  const focused = () => driver.switchTo().activeElement().getAttribute("aria-label");

  await inList.click();
  await picker(driver);
  expect(await focused()).toBe(`Send ${TORRENTS[0].name} to Transmission`);
  await (await sendButton(driver, TORRENTS[1].name)).click();
  expect(await endIn(driver, "#nexh_torrents")).toBe(`Added as "${TARGET}".`);
  await driver.switchTo().activeElement().sendKeys(Key.ESCAPE);

  expect(await driver.findElements(By.css("dialog"))).toEqual([]);
  expect(await focused()).toBe(`Send ${GALLERY.title} to Transmission`);
  expect(await endIn(driver, ".nexh-row-status")).toBe(`Added as "${TARGET}".`);
  expect(older.added.at(-1)?.metainfo).toBe(
    Buffer.from(torrentFile(TORRENTS[1].name)).toString("base64"),
  );
});

it("opens the pop-up in place of the site's window on a gallery's page, and leaves a click with Ctrl to the site", async () => {
  const { driver } = toolkit;
  await driver.get(`https://${EHENTAI}/g/${UPDATED.gid}/${UPDATED.token}/`);
  await driver.wait(until.elementLocated(By.id("nexh_gear")), 10_000);
  const link = await driver.findElement(By.partialLinkText("Torrent Download"));
  const tab = await driver.getWindowHandle();
  const windows = await driver.getAllWindowHandles();

  await link.click();
  await picker(driver);
  expect(await driver.getAllWindowHandles()).toEqual(windows);
  await driver.switchTo().activeElement().sendKeys(Key.ESCAPE);
  expect(await driver.findElements(By.css("dialog"))).toEqual([]);

  await driver.actions().keyDown(Key.CONTROL).click(link).keyUp(Key.CONTROL).perform();
  await driver.wait(
    async () => (await driver.getAllWindowHandles()).length > windows.length,
    10_000,
    "The site's window did not open.",
  );
  expect(await driver.findElements(By.css("dialog"))).toEqual([]);
  for (const handle of await driver.getAllWindowHandles()) {
    if (windows.includes(handle)) continue;
    await driver.switchTo().window(handle);
    await driver.close();
  }
  await driver.switchTo().window(tab);
});

it("keeps the background script awake through a sending that Transmission answers late, and no longer", async () => {
  const { driver } = toolkit;
  await setTransmission(driver, { address: slow.rpc });
  const began = Date.now();

  const said = await sendFromPage(driver, 1);

  const ended = Date.now();
  // The second torrent of the gallery, named after the gallery as the first.
  expect(said).toBe(`Added as "${TARGET}".`);
  expect(ended - began).toBeGreaterThan(LATE);
  expect(stops(await toolkit.backgroundChanges(), began, ended)).toEqual([]);
  await driver.wait(
    async () => stops(await toolkit.backgroundChanges(), ended, Infinity).length > 0,
    IDLE + 5_000,
    "The background script was kept awake after the sending.",
  );
});

/** When the background script was stopped between `from` and `to`. */
function stops(changes: BackgroundChange[], from: number, to: number): number[] {
  return changes
    .filter(
      (change) => change.state === "stopped" && change.at > from && change.at < to,
    )
    .map((change) => change.at);
}
