// A real Firefox with the built extension in it, for the browser tests.
//
// It is a Firefox of the tests' own: a new, empty profile that is thrown away
// when the browser quits, headless unless `E2E_HEADED=1`. `FIREFOX_BINARY`
// names another Firefox than the installed one.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Builder, type WebDriver } from "selenium-webdriver";
import { Options, ServiceBuilder } from "selenium-webdriver/firefox";

/** Where `pnpm run build` puts the extension. */
const BUILT = resolve(import.meta.dirname, "../../.output/firefox-mv3");

// Firefox gives an add-on's pages a random host in every profile. The tests
// choose it themselves, so that they know the address of each page.
const HOST = "6e1c3f6a-3c9e-4b7e-9d53-0a1f4d2b7c11";

type Manifest = {
  version: string;
  browser_specific_settings: { gecko: { id: string } };
};

// `installWebExtension` is newer than the types published for Selenium.
type FirefoxDriver = WebDriver & {
  installWebExtension(
    folder: string,
    options: { permanent: boolean },
  ): Promise<unknown>;
};

export type Toolkit = {
  driver: WebDriver;
  /** The address of one of the extension's own pages, such as `popup.html`. */
  page(name: string): string;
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

/** Start Firefox and install the built extension into it, as a temporary add-on. */
export async function startFirefox(): Promise<Toolkit> {
  const id = builtManifest().browser_specific_settings.gecko.id;

  const options = new Options();
  if (process.env.E2E_HEADED !== "1") options.addArguments("-headless");
  if (process.env.FIREFOX_BINARY) options.setBinary(process.env.FIREFOX_BINARY);
  options.setPreference(
    "extensions.webextensions.uuids",
    JSON.stringify({ [id]: HOST }),
  );
  // Nobody can click Firefox's own question when an extension asks for an
  // optional permission: without it, the request is granted.
  options.setPreference("extensions.webextOptionalPermissionPrompts", false);

  // Since Firefox 153, a page of an extension is opened only for a driver that
  // was started with access to the browser's own, privileged side.
  const service = new ServiceBuilder().addArguments("--allow-system-access");

  const driver = await new Builder()
    .forBrowser("firefox")
    .setFirefoxOptions(options)
    .setFirefoxService(service)
    .build();
  try {
    await (driver as FirefoxDriver).installWebExtension(BUILT, { permanent: false });
  } catch (error) {
    await driver.quit();
    throw error;
  }

  return {
    driver,
    page: (name) => `moz-extension://${HOST}/${name}`,
    quit: () => driver.quit(),
  };
}
