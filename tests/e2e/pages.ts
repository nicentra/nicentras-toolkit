// What the browser tests do on the extension's pages, as the owner does it.
import { By, Key, until, type WebDriver, type WebElement } from "selenium-webdriver";

/** The field a label names, by the label's `for`. */
export function field(driver: WebDriver, label: string): Promise<WebElement> {
  return driver.findElement(
    By.xpath(`//input[@id = //label[normalize-space() = '${label}']/@for]`),
  );
}

/** The button whose text is `name`. */
export function button(driver: WebDriver, name: string): WebElement {
  return driver.findElement(By.xpath(`//button[text()='${name}']`));
}

/**
 * Open the popup at `address` in the current tab, and wait until it shows its
 * blocks: until it knows which are there, they take room and are not seen, so
 * that none jumps, and have no text to read and nothing to click.
 */
export async function openPopup(driver: WebDriver, address: string): Promise<void> {
  await driver.get(address);
  const block = await driver.wait(until.elementLocated(By.css("h2")), 10_000);
  await driver.wait(until.elementIsVisible(block), 10_000);
}

/** Put `text` in place of what a field holds, as typing does. */
export async function type(
  driver: WebDriver,
  element: Promise<WebElement>,
  text: string,
): Promise<void> {
  const input = await element;
  // One call each: geckodriver would keep Ctrl down for what follows the chord.
  await input.sendKeys(Key.chord(Key.CONTROL, "a"));
  await input.sendKeys(Key.BACK_SPACE);
  await input.sendKeys(text);
  await driver.wait(
    async () => (await input.getAttribute("value")) === text,
    5_000,
    `A field did not take "${text}": it holds "${await input.getAttribute("value")}".`,
  );
}

/**
 * Give the options page, open in the current tab, the app's address and the
 * token, and wait until it says that it is connected.
 */
export async function connect(
  driver: WebDriver,
  address: string,
  token: string,
): Promise<void> {
  const status = await driver.wait(until.elementLocated(By.css("output")), 10_000);
  // The page fills both fields in from what the extension keeps, and says how
  // it stands only once it has: what is typed before that is written over.
  await driver.wait(
    async () => {
      const said = await status.getText();
      return said !== "" && said !== "Asking the app…";
    },
    10_000,
    "The options page did not say how it stands.",
  );
  await type(driver, field(driver, "Address of the app"), address);
  await type(driver, field(driver, "Token"), token);
  await button(driver, "Connect").click();
  await connected(driver, address);
}

/**
 * Wait until the options page, open in the current tab, says that it is
 * connected to the app at `address`: after `connect`, and by itself where it
 * is opened with a token kept.
 */
export async function connected(driver: WebDriver, address: string): Promise<void> {
  const status = await driver.wait(until.elementLocated(By.css("output")), 10_000);
  await driver.wait(
    until.elementTextIs(status, `Connected to Media Toolkit at ${address}.`),
    10_000,
  );
}

/**
 * Wait until the options page, open in the current tab, shows the page of the
 * tool named `title`: its heading, and its entry in the sidebar marked as the
 * page one is on.
 */
export async function showsTool(driver: WebDriver, title: string): Promise<void> {
  let shown = "";
  await driver
    .wait(async () => {
      shown = await driver.executeScript<string>(
        `return JSON.stringify({
           heading: document.querySelector("section[aria-labelledby] h2")?.textContent,
           marked: document.querySelector('a[aria-current="page"]')?.textContent,
         });`,
      );
      const { heading, marked } = JSON.parse(shown) as Record<string, unknown>;
      return heading === title && marked === title;
    }, 10_000)
    .catch(() => {
      throw new Error(`The options page does not show ${title}'s page: ${shown}`);
    });
}

/**
 * How well the words of an element stand out from what is under them, as
 * WCAG counts it (4.5 is enough for words): its colour, as see-through as it
 * is, over the grounds of all it stands in.
 */
export function contrastOf(driver: WebDriver, element: WebElement): Promise<number> {
  return driver.executeScript<number>(
    `const stack = [];
     for (let at = arguments[0]; at; at = at.parentElement) stack.unshift(at);
     const canvas = Object.assign(document.createElement("canvas"), { width: 1, height: 1 });
     const pen = canvas.getContext("2d", { willReadFrequently: true });
     const luminance = () => {
       const [r, g, b] = [...pen.getImageData(0, 0, 1, 1).data].map((value) => {
         const v = value / 255;
         return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
       });
       return 0.2126 * r + 0.7152 * g + 0.0722 * b;
     };
     const fill = (colour, alpha) => {
       pen.globalAlpha = alpha;
       pen.fillStyle = colour;
       pen.fillRect(0, 0, 1, 1);
     };
     fill("#fff", 1);
     let alpha = 1;
     for (const each of stack) {
       const style = getComputedStyle(each);
       alpha *= Number(style.opacity);
       fill(style.backgroundColor, alpha);
     }
     const under = luminance();
     fill(getComputedStyle(arguments[0]).color, alpha);
     const words = luminance();
     return (Math.max(under, words) + 0.05) / (Math.min(under, words) + 0.05);`,
    element,
  );
}

/**
 * Run `body`, the body of an async function, on the extension's page open in
 * the current tab, where `browser` is the extension's API, and give back what
 * it returns. `args` are its `args`. What only a test does to the browser (a
 * container made, a cookie put in) is done so, as the extension's own page.
 */
export async function inExtension<T>(
  driver: WebDriver,
  body: string,
  ...args: unknown[]
): Promise<T> {
  const answer = await driver.executeAsyncScript<{ value?: T; error?: string }>(
    `const done = arguments[arguments.length - 1];
     const args = Array.from(arguments).slice(0, -1);
     (async () => { ${body} })().then(
       (value) => done({ value }),
       (error) => done({ error: String(error) }),
     );`,
    ...args,
  );
  if (answer.error !== undefined) throw new Error(answer.error);
  return answer.value as T;
}

/**
 * What the extension's page open in the current tab shows, and what the
 * browser has that it goes by, for a test that failed to say: the page's
 * text, the containers, the names of the cookies of `site` in each cookie
 * store, and the tabs. Names only, though the tests' values are made up.
 */
export async function whatIsThere(driver: WebDriver, site: string): Promise<string> {
  const there = await inExtension(
    driver,
    `const site = args[0];
     let containers;
     try {
       containers = (await browser.contextualIdentities.query({})).map(
         ({ cookieStoreId, name }) => ({ cookieStoreId, name }),
       );
     } catch (error) {
       containers = String(error);
     }
     const stores = ["firefox-default"];
     if (Array.isArray(containers))
       for (const { cookieStoreId } of containers) stores.push(cookieStoreId);
     const cookies = {};
     for (const storeId of stores) {
       try {
         const found = await browser.cookies.getAll({
           domain: site, storeId, firstPartyDomain: null, partitionKey: {},
         });
         cookies[storeId] = found.map((cookie) => cookie.name);
       } catch (error) {
         cookies[storeId] = String(error);
       }
     }
     const tabs = (await browser.tabs.query({})).map((tab) => ({
       url: tab.url, store: tab.cookieStoreId, status: tab.status,
     }));
     return {
       browser: navigator.userAgent,
       page: document.body.innerText,
       containers, cookies, tabs,
     };`,
    site,
  );
  return JSON.stringify(there, null, 2);
}
