// Twitter nHanced's share button (#75), on the stand-in X's post: a click
// copies the post's link, likes it, reposts it and follows its poster
// through X's own controls; a second click takes the like and the repost
// back, and leaves the follow.
import { By, until } from "selenium-webdriver";
import { afterAll, beforeAll, expect, it } from "vitest";
import { X_POSTS } from "../../src/test/x.ts";
import { startFirefox, type Toolkit } from "./firefox.ts";
import { standInX, X, type XStandIn } from "./x.ts";

let toolkit: Toolkit;
let x: XStandIn;

beforeAll(async () => {
  x = standInX();
  toolkit = await startFirefox({ sites: { [X]: x.answer } });
});

afterAll(async () => {
  await toolkit?.quit();
});

const POST = X_POSTS.fresh;

it("shares a post on Twitter in one click, and takes the like and the retweet back in a second", async () => {
  const { driver } = toolkit;
  await driver.get(`https://${X}/${POST.user}/status/${POST.id}`);
  const button = await driver.wait(
    until.elementLocated(By.css("button.tnx-share-button")),
    10_000,
  );
  expect(await button.getAttribute("aria-label")).toBe(
    `Copy the link, like, retweet and follow @${POST.user}`,
  );

  /** Wait for the toast to say `words`. */
  const toastSays = async (words: string) => {
    try {
      await driver.wait(async () => {
        const toast = await driver.findElements(By.css(".tnx-toast"));
        return toast[0] && (await toast[0].getAttribute("textContent")) === words;
      }, 15_000);
    } catch (error) {
      const shown = await driver.executeScript(
        "return document.querySelector('.tnx-toast')?.textContent ?? 'no toast'",
      );
      throw new Error(
        `The toast said: ${String(shown)}; X was told of ${JSON.stringify(x.done)}`,
        {
          cause: error,
        },
      );
    }
  };

  /** Wait until the stand-in has heard of `count` things done: the page reports each as it does it. */
  const heard = (count: number) =>
    driver.wait(
      () => x.done.length >= count,
      5_000,
      `X was told of ${JSON.stringify(x.done)}`,
    );

  await button.click();
  await toastSays(`Copied the link, liked, retweeted and followed @${POST.user}.`);
  await heard(3);
  expect(x.done).toEqual([
    { action: "like", id: POST.id },
    { action: "repost", id: POST.id },
    { action: "follow", user: POST.user },
  ]);
  expect(await button.getAttribute("aria-pressed")).toBe("true");

  await button.click();
  await toastSays("Took back the like and the retweet.");
  await heard(5);
  expect(x.done.slice(3)).toEqual([
    { action: "unlike", id: POST.id },
    { action: "unrepost", id: POST.id },
  ]);
  expect(x.following).toContain(POST.user);
  expect(await button.getAttribute("aria-pressed")).toBe("false");
});
