// What a state is brought about in: the tests' own Firefox (`startFirefox`),
// with an empty profile and the built extension, and every stand-in the
// browser tests use, fresh for each state. Nothing reaches a real site or a
// real app: the stand-ins listen on 127.0.0.1 alone, and the tests' proxy
// answers the sites' addresses with stand-ins and refuses every other.
import {
  By,
  type Locator,
  until,
  type WebDriver,
  type WebElement,
} from "selenium-webdriver";
import type { LanraragiOptions } from "../../src/test/lanraragi.ts";
import type { QbittorrentOptions } from "../../src/test/qbittorrent.ts";
import type { ShokoOptions } from "../../src/test/shoko.ts";
import type { TransmissionOptions } from "../../src/test/transmission.ts";
import { standInAnimeSites } from "../../tests/e2e/anime-sites.ts";
import {
  CDN,
  DANBOORU,
  type DanbooruStandIn,
  standInCdn,
  standInDanbooru,
} from "../../tests/e2e/danbooru.ts";
import { type EHentaiStandIn, standInEHentai } from "../../tests/e2e/e-hentai.ts";
import { startFirefox, type Toolkit } from "../../tests/e2e/firefox.ts";
import { inExtension } from "../../tests/e2e/pages.ts";
import {
  PIXIV,
  PIXIV_FILES,
  type PixivFileServer,
  type PixivServer,
  standInPixivFiles,
  standInPixivServer,
} from "../../tests/e2e/pixiv.ts";
import {
  type AppStandIn,
  type LanraragiServer,
  type ShokoServer,
  standInLanraragi,
  standInShoko,
  type QbittorrentServer,
  standInQbittorrent,
  standInTransmission,
  type TransmissionServer,
} from "../../tests/e2e/stand-ins.ts";
import { standInX, X, X_FILES, xFiles, type XStandIn } from "../../tests/e2e/x.ts";
import { madeUpSites, standInMediaToolkit } from "./media-world.ts";
import type { Named, PageName } from "./pick.ts";

export type Scene = {
  driver: WebDriver;
  /** The address of one of the extension's own pages, such as `popup.html`. */
  page: (name: string) => string;
  /** Media Toolkit's stand-in app, listing the made-up sites (`media-world.ts`). */
  app: AppStandIn;
  /** The stand-in Danbooru, at its own address. */
  danbooru: DanbooruStandIn;
  /** The stand-in E-Hentai, ExHentai, their API and the tracker, at their own addresses. */
  ehentai: EHentaiStandIn;
  /** The stand-in X, at its own address, signed in. */
  x: XStandIn;
  /** The stand-in pixiv, at its own address: signed in once a state puts its cookie in. */
  pixiv: PixivServer;
  /** pixiv's picture server, at its own address. */
  pixivFiles: PixivFileServer;
  /** Start a stand-in Transmission on 127.0.0.1, closed with the scene. */
  transmission: (options?: TransmissionOptions) => Promise<TransmissionServer>;
  /** Start a stand-in qBittorrent on 127.0.0.1, closed with the scene. */
  qbittorrent: (options?: QbittorrentOptions) => Promise<QbittorrentServer>;
  /** Start a stand-in LANraragi on 127.0.0.1, closed with the scene. */
  lanraragi: (options?: LanraragiOptions) => Promise<LanraragiServer>;
  /**
   * Start a stand-in Shoko on 127.0.0.1, closed with the scene. The sites
   * about its series are at their own addresses (`PAGES` of `anime-sites.ts`).
   */
  shoko: (options?: ShokoOptions) => Promise<ShokoServer>;
  /**
   * Keep `values` in the extension's storage, under their keys, from a page
   * of the extension, as its tools keep them: the one open in the current
   * tab, else one opened for it in a tab of its own and closed again.
   */
  keep: (values: Record<string, unknown>) => Promise<void>;
  /** Wait for what `locator` finds, saying `what` was not there where it is not. */
  waitFor: (locator: Locator, what: string, ms?: number) => Promise<WebElement>;
  /** Wait until `condition` holds, saying `what` did not happen where it does not. */
  waitUntil: (
    condition: () => Promise<boolean> | boolean,
    what: string,
    ms?: number,
  ) => Promise<void>;
};

/** A state: its name, its page, and what brings the page into it. */
export type State = Named & {
  /**
   * The windows of its page it is pictured in, by their labels (`WINDOWS`
   * of `pick.ts`), where not all of them: what only a narrow window shows.
   */
  windows?: readonly string[];
  /**
   * Bring the page into the state, with the window at the page's first width.
   * It ends on the page that is pictured, in the current tab.
   */
  reach: (scene: Scene) => Promise<void>;
};

/** Start the stand-ins and Firefox, for one state. */
export async function openScene(): Promise<Scene & { close(): Promise<void> }> {
  const closing: (() => Promise<void>)[] = [];
  const close = async () => {
    for (const closer of closing.toReversed()) await closer().catch(() => undefined);
  };
  try {
    const app = await standInMediaToolkit();
    closing.push(app.close);
    const danbooru = standInDanbooru();
    const ehentai = standInEHentai();
    const x = standInX();
    const pixiv = standInPixivServer();
    const pixivFiles = standInPixivFiles();
    const toolkit: Toolkit = await startFirefox({
      sites: {
        [DANBOORU]: danbooru.answer,
        [CDN]: standInCdn().answer,
        ...ehentai.sites,
        [X]: x.answer,
        [X_FILES]: xFiles,
        [PIXIV]: pixiv.listener,
        [PIXIV_FILES]: pixivFiles.answer,
        ...standInAnimeSites().sites,
        ...madeUpSites(),
      },
      preferences: {
        // Nothing moves into place while it is pictured: the pages honour it.
        "ui.prefersReducedMotion": 1,
      },
    });
    closing.push(() => toolkit.quit());
    const { driver } = toolkit;

    const waitFor: Scene["waitFor"] = async (locator, what, ms = 15_000) => {
      try {
        return await driver.wait(until.elementLocated(locator), ms);
      } catch {
        throw new Error(`${what} was not there at ${await driver.getCurrentUrl()}.`);
      }
    };
    const waitUntil: Scene["waitUntil"] = async (condition, what, ms = 15_000) => {
      try {
        await driver.wait(async () => await condition(), ms);
      } catch {
        throw new Error(`${what} did not happen at ${await driver.getCurrentUrl()}.`);
      }
    };

    return {
      driver,
      page: (name) => toolkit.page(name),
      app,
      danbooru,
      ehentai,
      x,
      pixiv,
      pixivFiles,
      transmission: async (options) => {
        const server = await standInTransmission(options);
        closing.push(server.close);
        return server;
      },
      qbittorrent: async (options) => {
        const server = await standInQbittorrent(options);
        closing.push(server.close);
        return server;
      },
      lanraragi: async (options) => {
        const server = await standInLanraragi(options);
        closing.push(server.close);
        return server;
      },
      shoko: async (options) => {
        const server = await standInShoko(options);
        closing.push(server.close);
        return server;
      },
      keep: async (values) => {
        const keep = () =>
          inExtension(driver, "await browser.storage.local.set(args[0]);", values);
        if ((await driver.getCurrentUrl()).startsWith(toolkit.page(""))) {
          await keep();
          return;
        }
        const tab = await driver.getWindowHandle();
        await driver.switchTo().newWindow("tab");
        await driver.get(toolkit.page("popup.html"));
        await keep();
        await driver.close();
        await driver.switchTo().window(tab);
      },
      waitFor,
      waitUntil,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

/** How tall the viewport is: a desktop's window. */
const HEIGHT = 900;

/**
 * Make the page's viewport `width` wide and `height` tall. The window is
 * larger than its viewport by its frame, which is measured. A viewport of that
 * size already is left as it is: a page hears of a resize, and closes on it
 * what floats over it (Danbooru nHanced's menus).
 */
export async function fitWindow(
  driver: WebDriver,
  width: number,
  height = HEIGHT,
): Promise<void> {
  const window = driver.manage().window();
  const [outer, [innerWidth, innerHeight]] = await Promise.all([
    window.getRect(),
    driver.executeScript<[number, number]>(
      "return [window.innerWidth, window.innerHeight];",
    ),
  ]);
  if (innerWidth === width && innerHeight === height) return;
  await window.setRect({
    width: width + (outer.width - innerWidth),
    height: height + (outer.height - innerHeight),
  });
}

/**
 * Take the picture of a state's page, as PNG in base64: the popup's
 * `<body>`, which is as wide as the popup; the options page whole, the
 * sidebar beside the tool's page (or the bar over it, in a narrow window);
 * the window of a site's page, as the owner sees it. Firefox pictures no
 * more than the viewport shows, so the viewport of the popup and of the
 * options page is made as tall as the page first, and its height put back
 * after: the window of `width`.
 */
export async function picture(
  driver: WebDriver,
  state: Named,
  width: number,
): Promise<string> {
  if (state.page !== "site") {
    const tall = await driver.executeScript<number>(
      "return document.documentElement.scrollHeight;",
    );
    await fitWindow(driver, width, Math.max(HEIGHT, tall));
  }
  await settle(driver);
  const of: Record<PageName, () => Promise<string>> = {
    popup: () => driver.findElement(By.css("body")).takeScreenshot(),
    options: () => driver.takeScreenshot(),
    site: () => driver.takeScreenshot(),
  };
  try {
    return await of[state.page]();
  } finally {
    if (state.page !== "site") await fitWindow(driver, width);
  }
}

/**
 * Wait until the page has its fonts and has drawn what it changed last, as
 * after a change of the window's width.
 */
async function settle(driver: WebDriver): Promise<void> {
  await driver.executeAsyncScript(
    `const done = arguments[arguments.length - 1];
     document.fonts.ready.then(() =>
       requestAnimationFrame(() => requestAnimationFrame(() => done())),
     );`,
  );
  await driver.sleep(250);
}
