// A gallery's torrent sent to qBittorrent, which the owner chooses on the
// options page in place of Transmission: its address and its API key given
// there, its connection tested, and a torrent sent from the site's list. It is
// on another machine, over plain HTTP, where Firefox sends each POST with the
// extension's own `Origin`, which qBittorrent takes with the key alone.
import { By, Key, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { SINGLE, torrentFile } from "../../src/test/e-hentai.ts";
import {
  type EHentaiStandIn,
  EXHENTAI,
  standInEHentai,
  TRACKER_COOKIE,
} from "./e-hentai.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { button, field, inExtension, type, whatIsThere } from "./pages.ts";
import { type QbittorrentServer, standInQbittorrent } from "./stand-ins.ts";

const AT_HOME = "http://nas.example:8080";
/** A made-up API key. */
const KEY = "a made up key";
const FOLDER = "/downloads/galleries";
const TARGET = `${SINGLE.title} [GID ${SINGLE.gid} GT ${SINGLE.token}].zip`;

let toolkit: Toolkit;
let ehentai: EHentaiStandIn;
let qbittorrent: QbittorrentServer;

beforeAll(async () => {
  ehentai = standInEHentai();
  // It takes a moment to load a torrent, and to rename its file.
  qbittorrent = await standInQbittorrent({ apiKey: KEY, late: 2 });
  toolkit = await startFirefox({
    sites: { ...ehentai.sites, [AT_HOME]: qbittorrent.answer },
  });
  // The owner is signed in to ExHentai, outside containers.
  await toolkit.driver.get(toolkit.page("options.html"));
  await inExtension(
    toolkit.driver,
    `await browser.cookies.set({
       url: "https://" + args[2] + "/", name: args[0], value: args[1],
       secure: true, storeId: "firefox-default",
     });`,
    TRACKER_COOKIE.name,
    TRACKER_COOKIE.value,
    EXHENTAI,
  );
});

afterAll(async () => {
  await toolkit?.quit();
  await qbittorrent?.close();
});

/** Send the gallery's one torrent from ExHentai's list, and say what came of it. */
async function sendFromList(driver: WebDriver): Promise<string> {
  await driver.get(`https://${EXHENTAI}/?inline_set=dm_t`);
  const send = await driver.wait(
    until.elementLocated(
      By.css(`.nexh-send[aria-label="Send ${SINGLE.title} to qBittorrent"]`),
    ),
    10_000,
  );
  await send.click();
  const ended = await driver.wait(
    until.elementLocated(By.css(".nexh-row-status .nexh-tr-status:is(.done, .error)")),
    20_000,
  );
  return ended.getText();
}

it("is chosen on the options page, and says its version on the test of the connection", async () => {
  const { driver } = toolkit;
  await driver.get(toolkit.page("options.html#eh-nhanced/torrents"));
  const choice = await driver.wait(
    until.elementLocated(
      By.xpath(
        "//*[@role='combobox'][@id=//label[normalize-space()='Torrent application']/@for or contains(@aria-labelledby, //*[normalize-space()='Torrent application']/@id)]",
      ),
    ),
    10_000,
  );
  await choice.click();
  const option = await driver.wait(
    until.elementLocated(
      By.xpath("//*[@role='option'][normalize-space()='qBittorrent']"),
    ),
    10_000,
  );
  await option.click();
  await driver.wait(
    until.elementLocated(By.xpath("//label[normalize-space()='API key']")),
    10_000,
  );
  for (const [label, value] of [
    ["Address", AT_HOME],
    ["API key", KEY],
    ["Download folder", FOLDER],
  ] as const) {
    await type(driver, field(driver, label), value);
    await (await field(driver, label)).sendKeys(Key.TAB);
  }

  await button(driver, "Test connection").click();

  const said = await driver
    .wait(
      until.elementLocated(
        By.xpath("//span[starts-with(normalize-space(), 'Connected to')]"),
      ),
      10_000,
    )
    .catch(async () => {
      throw new Error(await whatIsThere(driver, "qBittorrent"));
    });
  expect(await said.getText()).toBe("Connected to qBittorrent 5.3.2.");
});

it("is sent a gallery's torrent from the list, into the folder set, renamed to the gallery's title", async () => {
  expect(await sendFromList(toolkit.driver)).toBe(`Added as "${TARGET}".`);

  const [torrent] = SINGLE.torrents;
  expect(qbittorrent.added).toEqual([
    {
      contents: Buffer.from(torrentFile(torrent.name)).toString("base64"),
      savepath: FOLDER,
      contentLayout: "Original",
    },
  ]);
  expect(qbittorrent.renamed).toEqual([
    { what: "renameFile", from: torrent.name, to: TARGET },
    { what: "rename", from: torrent.hash, to: TARGET },
  ]);
  expect(
    qbittorrent.arrived.every(({ authorization }) => authorization === `Bearer ${KEY}`),
  ).toBe(true);
});

it("has a torrent it was sent before, which the list says, with the mark that it was sent", async () => {
  const { driver } = toolkit;

  expect(await sendFromList(driver)).toBe(`Already in qBittorrent as "${TARGET}".`);

  const mark = await driver.findElement(By.css(".nexh-mark"));
  expect(await mark.getText()).toBe("Sent today");
});
