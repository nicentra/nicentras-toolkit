// A real Firefox with the built extension in it, for the browser tests.
//
// It is a Firefox of the tests' own: a new, empty profile that is thrown away
// when the browser quits, headless unless `E2E_HEADED=1`. `FIREFOX_BINARY`
// names another Firefox than the installed one. It goes through the tests'
// proxy (`proxy.ts`), which reaches the stand-ins at real sites' addresses
// that a test names, and nothing of the internet.
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Builder, type WebDriver } from "selenium-webdriver";
import { Context, Options, ServiceBuilder } from "selenium-webdriver/firefox.js";
import { proxyPreferences, type Sites, startProxy } from "./proxy.ts";

/** Where `pnpm run build` puts the extension. */
const BUILT = resolve(import.meta.dirname, "../../.output/firefox-mv3");

// Firefox gives an add-on's pages a random host in every profile. The tests
// choose it themselves, so that they know the address of each page.
const HOST = "6e1c3f6a-3c9e-4b7e-9d53-0a1f4d2b7c11";

export type Manifest = {
  version: string;
  host_permissions: string[];
  content_scripts: { matches: string[] }[];
  browser_specific_settings: { gecko: { id: string } };
};

// `installWebExtension` is newer than the types published for Selenium.
type FirefoxDriver = WebDriver & {
  installWebExtension(
    folder: string,
    options: { permanent: boolean },
  ): Promise<unknown>;
  setContext(context: Context): Promise<void>;
};

/**
 * What Firefox says of the extension's background script: `starting`,
 * `running`, `suspending` (its idle time is up) or `stopped`.
 */
export type BackgroundState = "starting" | "running" | "suspending" | "stopped";

/** A change of the background script's state, and when, in ms since 1970. */
export type BackgroundChange = { at: number; state: BackgroundState };

/**
 * What became of a tab of Firefox's window, as its tab strip sees it: it was
 * opened, hidden, shown or closed, or its page changed (`load`, a top-level
 * location change, `url` being the new address). `tab` names the tab for as
 * long as Firefox runs, `hidden` is whether it was hidden then, and `at` is
 * in ms of the window's clock.
 */
export type TabChange = {
  at: number;
  change: "open" | "hide" | "show" | "close" | "load";
  tab: string;
  hidden: boolean;
  url: string | null;
};

export type Toolkit = {
  driver: WebDriver;
  /** The address of one of the extension's own pages, such as `popup.html`. */
  page(name: string): string;
  /**
   * Every change of the background script's state since Firefox started, as
   * Firefox's own side sees it, which no page of the extension can.
   */
  backgroundChanges(): Promise<BackgroundChange[]>;
  /**
   * Stop the background script now, whatever keeps it awake, as Firefox does
   * when it quits or crashes in the middle of something.
   */
  stopBackground(): Promise<void>;
  /** Every change of a tab of Firefox's window since it started, as its tab strip sees it. */
  tabChanges(): Promise<TabChange[]>;
  /** The addresses of the tabs the tab strip shows, the hidden ones left out. */
  shownTabs(): Promise<string[]>;
  /**
   * The text on Firefox's clipboard, which is emptied with it, so that what is
   * there the next time was copied since.
   */
  takeClipboard(): Promise<string>;
  /**
   * The items of Firefox's own right-click menu, as the menu that is open
   * shows them: their words, one in a submenu after those of the item it is
   * in ("Search on > Danbooru"). Waits for it to open.
   */
  menuItems(): Promise<string[]>;
  /** Choose the item of that menu that says `words`, as `menuItems` has them, as a click does, which closes it. */
  chooseFromMenu(words: string): Promise<void>;
  /** Close that menu with nothing chosen. */
  closeMenu(): Promise<void>;
  /** What the proxy refused, as `host:port` or an address. */
  refused: string[];
  quit(): Promise<void>;
};

/** The manifest of the extension as it was built. */
export function builtManifest(): Manifest {
  const file = resolve(BUILT, "manifest.json");
  if (!existsSync(file)) {
    throw new Error(`No built extension in ${BUILT}. Run \`pnpm run build\` first.`);
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

/**
 * Start Firefox and install the built extension into it, as a temporary add-on.
 * `preferences` are set in its profile, over the tests' own. `sites` are the
 * stand-ins at real addresses, by host, which the proxy hands that host's
 * requests to. With `updatedFrom`, the extension is there by an update: an
 * older one is installed first, whose manifest is the built one's as
 * `updatedFrom` changes it. Firefox gives the sites of the manifest as it
 * installs an extension, and none that an update adds.
 */
export async function startFirefox({
  preferences = {},
  sites = {},
  updatedFrom,
}: {
  preferences?: Record<string, string | number | boolean>;
  sites?: Sites;
  updatedFrom?: (manifest: Manifest) => void;
} = {}): Promise<Toolkit> {
  const id = builtManifest().browser_specific_settings.gecko.id;
  const proxy = await startProxy(sites);

  const options = new Options();
  // The proxy's certificate is the tests' own, which no authority signed.
  options.setAcceptInsecureCerts(true);
  for (const [name, value] of Object.entries(proxyPreferences(proxy.port))) {
    options.setPreference(name, value);
  }
  if (process.env.E2E_HEADED !== "1") options.addArguments("-headless");
  if (process.env.FIREFOX_BINARY) options.setBinary(process.env.FIREFOX_BINARY);
  options.setPreference(
    "extensions.webextensions.uuids",
    JSON.stringify({ [id]: HOST }),
  );
  // Nobody can click Firefox's own question when an extension asks for an
  // optional permission: without it, the request is granted.
  options.setPreference("extensions.webextOptionalPermissionPrompts", false);
  for (const [name, value] of Object.entries(preferences)) {
    options.setPreference(name, value);
  }

  // Since Firefox 153, a page of an extension is opened only for a driver that
  // was started with access to the browser's own, privileged side.
  const service = new ServiceBuilder().addArguments("--allow-system-access");

  let driver: FirefoxDriver;
  try {
    driver = (await new Builder()
      .forBrowser("firefox")
      .setFirefoxOptions(options)
      .setFirefoxService(service)
      .build()) as FirefoxDriver;
  } catch (error) {
    await proxy.close();
    throw error;
  }
  try {
    if (updatedFrom) await installOlder(driver, updatedFrom);
    await driver.installWebExtension(BUILT, { permanent: false });
    await privileged(driver, WATCH_BACKGROUND, id);
    await privileged(driver, WATCH_TABS);
  } catch (error) {
    await driver.quit();
    await proxy.close();
    throw error;
  }

  return {
    driver,
    page: (name) => `moz-extension://${HOST}/${name}`,
    backgroundChanges: () => privileged(driver, READ_BACKGROUND, id),
    stopBackground: () => privileged(driver, STOP_BACKGROUND, id),
    tabChanges: () => privileged(driver, READ_TABS),
    shownTabs: () => privileged(driver, SHOWN_TABS),
    takeClipboard: () => privileged(driver, TAKE_CLIPBOARD),
    menuItems: async () => {
      let items: string[] | null = null;
      await driver.wait(
        async () => (items = await privileged(driver, MENU_ITEMS)) !== null,
        10_000,
        "Firefox's right-click menu did not open.",
      );
      return items ?? [];
    },
    chooseFromMenu: (words) => privileged(driver, CHOOSE_FROM_MENU, words),
    closeMenu: () => privileged(driver, CLOSE_MENU),
    refused: proxy.refused,
    quit: async () => {
      try {
        await driver.quit();
      } finally {
        await proxy.close();
      }
    },
  };
}

/** Install the built extension as an older version of it, with its manifest changed. */
async function installOlder(
  driver: FirefoxDriver,
  change: (manifest: Manifest) => void,
): Promise<void> {
  const older = mkdtempSync(join(tmpdir(), "nicentras-toolkit-older-"));
  try {
    cpSync(BUILT, older, { recursive: true });
    const manifest = { ...builtManifest(), version: "0.0.1" };
    change(manifest);
    writeFileSync(join(older, "manifest.json"), JSON.stringify(manifest));
    await driver.installWebExtension(older, { permanent: false });
  } finally {
    rmSync(older, { recursive: true, force: true });
  }
}

// Run on Firefox's own side: write down every change of the extension's
// background state, as Firefox's idle timer and its wake-ups make them. Firefox
// sets the state on its \`Extension\`, through an accessor; one on the object
// itself sees each change as it is made. The list is kept there too, since
// each privileged script runs in a sandbox of its own.
const WATCH_BACKGROUND = `
  const extension = WebExtensionPolicy.getByID(arguments[0]).extension;
  const changes = (extension.toolkitBackgroundChanges = []);
  const own = Object.getPrototypeOf(extension);
  const accessor = Object.getOwnPropertyDescriptor(own, "backgroundState")
    ?? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(own), "backgroundState");
  Object.defineProperty(extension, "backgroundState", {
    configurable: true,
    get() {
      return accessor.get.call(this);
    },
    set(state) {
      accessor.set.call(this, state);
      if (changes.at(-1)?.state !== state) changes.push({ at: Date.now(), state });
    },
  });
  changes.push({ at: Date.now(), state: extension.backgroundState });
`;

const READ_BACKGROUND = `
  return [...WebExtensionPolicy.getByID(arguments[0]).extension.toolkitBackgroundChanges];
`;

// Firefox's own way for its tests to stop an event page, past what would
// keep it awake (the reasons its idle timer is reset for).
const STOP_BACKGROUND = `
  return WebExtensionPolicy.getByID(arguments[0]).extension.terminateBackground({
    ignoreDevToolsAttached: true,
    disableResetIdleForTest: true,
  });
`;

// Run on Firefox's own side: write down what becomes of each tab of the
// window, by its tab strip's own events and its browsers' location changes,
// which no page of the extension sees as they happen. A tab is named by its
// panel's id. The list is kept on the window.
const WATCH_TABS = `
  const win = Services.wm.getMostRecentWindow("navigator:browser");
  const changes = (win.toolkitTabChanges = []);
  const note = (change, tab, url) =>
    changes.push({
      at: win.performance.now(),
      change,
      tab: tab.linkedPanel,
      hidden: tab.hidden,
      url: url ?? tab.linkedBrowser?.currentURI?.spec ?? null,
    });
  for (const [type, change] of [
    ["TabOpen", "open"],
    ["TabHide", "hide"],
    ["TabShow", "show"],
    ["TabClose", "close"],
  ])
    win.gBrowser.tabContainer.addEventListener(type, (event) => note(change, event.target));
  win.gBrowser.addTabsProgressListener({
    onLocationChange(browser, webProgress, request, location) {
      if (!webProgress.isTopLevel) return;
      const tab = win.gBrowser.getTabForBrowser(browser);
      if (tab) note("load", tab, location.spec);
    },
  });
`;

const READ_TABS = `
  return [...Services.wm.getMostRecentWindow("navigator:browser").toolkitTabChanges];
`;

const SHOWN_TABS = `
  return Services.wm
    .getMostRecentWindow("navigator:browser")
    .gBrowser.visibleTabs.map((tab) => tab.linkedBrowser.currentURI.spec);
`;

const TAKE_CLIPBOARD = `
  const { classes, interfaces } = Components;
  const { clipboard } = Services;
  const held = classes["@mozilla.org/widget/transferable;1"]
    .createInstance(interfaces.nsITransferable);
  held.init(null);
  held.addDataFlavor("text/plain");
  clipboard.getData(held, clipboard.kGlobalClipboard);
  const text = {};
  try {
    held.getTransferData("text/plain", text);
  } catch {
    return "";
  }
  clipboard.emptyClipboard(clipboard.kGlobalClipboard);
  return text.value.QueryInterface(interfaces.nsISupportsString).data;
`;

// Firefox's own right-click menu of a page, which no WebDriver command
// reaches: it is an element of the window.
const MENU_ITEMS = `
  const menu = Services.wm
    .getMostRecentWindow("navigator:browser")
    .document.getElementById("contentAreaContextMenu");
  if (menu.state !== "open") return null;
  const words = (item) => {
    const outer = item.parentElement.closest("menu");
    return (outer ? words(outer) + " > " : "") + item.label;
  };
  return [...menu.querySelectorAll("menuitem, menu")]
    .filter((item) => !item.hidden)
    .map(words);
`;

const CHOOSE_FROM_MENU = `
  return (async (path) => {
    let menu = Services.wm
      .getMostRecentWindow("navigator:browser")
      .document.getElementById("contentAreaContextMenu");
    for (const [at, words] of path.entries()) {
      const item = [...menu.children].find((each) => !each.hidden && each.label === words);
      if (!item)
        throw new Error("The menu has no item " + path.slice(0, at + 1).join(" > "));
      if (at === path.length - 1) return menu.activateItem(item);
      // A submenu's items can be chosen once it is open.
      menu = item.menupopup;
      const shown = new Promise((done) =>
        menu.addEventListener("popupshown", done, { once: true }));
      item.openMenu(true);
      await shown;
    }
  })(arguments[0].split(" > "));
`;

const CLOSE_MENU = `
  const win = Services.wm.getMostRecentWindow("navigator:browser");
  const menu = win.document.getElementById("contentAreaContextMenu");
  if (menu.state === "closed") return;
  const closed = new Promise((done) =>
    menu.addEventListener("popuphidden", done, { once: true }));
  menu.hidePopup();
  return closed;
`;

/** Run a script on Firefox's privileged side, and come back to the pages. */
async function privileged<T>(
  driver: FirefoxDriver,
  script: string,
  ...args: unknown[]
): Promise<T> {
  await driver.setContext(Context.CHROME);
  try {
    return await driver.executeScript<T>(script, ...args);
  } finally {
    await driver.setContext(Context.CONTENT);
  }
}
