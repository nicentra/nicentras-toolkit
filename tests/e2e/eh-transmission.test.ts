// A gallery's torrent sent to Transmission (#48): from its button on the
// stand-in torrents page, downloaded from the stand-in tracker with the
// browser's cookies, added to a stand-in Transmission and renamed to the
// gallery's title; the options page's test of the connection; and a sending
// that Transmission answers late, which Firefox would cut off where the
// background script were not kept awake (#7). The background script's idle
// time is short here, so that every test also shows it kept awake.
import { By, Key, until, type WebDriver } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { GALLERY, TORRENTS, torrentFile } from "../../src/test/e-hentai.ts";
import {
  type EHentaiStandIn,
  EHENTAI,
  standInEHentai,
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
const TORRENTS_PAGE = `https://${EHENTAI}/gallerytorrents.php?gid=${GALLERY.gid}&t=${GALLERY.token}`;

let toolkit: Toolkit;
let ehentai: EHentaiStandIn;
/** A Transmission 4.1, which speaks JSON-RPC 2.0, behind a user name and a password. */
let transmission: TransmissionServer;
/** A Transmission 4.0, which speaks the old protocol. */
let older: TransmissionServer;
/** A Transmission that takes its time to add a torrent. */
let slow: TransmissionServer;

beforeAll(async () => {
  ehentai = standInEHentai();
  transmission = await standInTransmission({ username: USERNAME, password: PASSWORD });
  older = await standInTransmission({
    rpcVersion: "5.4.0",
    version: "4.0.6 (stand-in)",
  });
  slow = await standInTransmission({ addAfter: LATE });
  toolkit = await startFirefox({
    sites: ehentai.sites,
    preferences: { "extensions.background.idle.timeout": IDLE },
  });
  // The owner is signed in to the tracker, outside containers.
  const { driver } = toolkit;
  await driver.get(toolkit.page("options.html"));
  await inExtension(
    driver,
    `await browser.cookies.set({
       url: "https://ehtracker.org/", name: args[0], value: args[1],
       secure: true, storeId: "firefox-default",
     });`,
    TRACKER_COOKIE.name,
    TRACKER_COOKIE.value,
  );
});

afterAll(async () => {
  await toolkit?.quit();
  await Promise.all([transmission, older, slow].map((server) => server?.close()));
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
    { path: expect.stringMatching(/\.torrent$/), signedIn: true },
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

it("says the version and the protocol of Transmission on the options page's test of the connection", async () => {
  const { driver } = toolkit;
  await setTransmission(driver, { address: older.rpc });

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
