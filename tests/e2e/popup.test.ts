import { By, until } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { builtManifest, startFirefox, type Toolkit } from "./firefox.ts";

let toolkit: Toolkit;

beforeAll(async () => {
  toolkit = await startFirefox();
});

afterAll(async () => {
  await toolkit?.quit();
});

it("opens its popup in Firefox and says which version is installed", async () => {
  const { driver } = toolkit;
  await driver.get(toolkit.page("popup.html"));

  const heading = await driver.wait(until.elementLocated(By.css("h1")), 10_000);
  expect(await heading.getText()).toBe("Nicentra's Toolkit");

  const version = await driver
    .findElement(By.xpath("//header//p[starts-with(., 'Version ')]"))
    .getText();
  expect(version).toBe(`Version ${builtManifest().version}`);
});
