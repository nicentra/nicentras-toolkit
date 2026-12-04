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
  const status = await driver.wait(
    until.elementLocated(By.css("[role=status]")),
    10_000,
  );
  await type(driver, field(driver, "Address of the app"), address);
  await type(driver, field(driver, "Token"), token);
  await button(driver, "Connect").click();
  await driver.wait(
    until.elementTextIs(status, `Connected to Media Toolkit at ${address}.`),
    10_000,
  );
}
