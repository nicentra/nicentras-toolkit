// Media Toolkit's states, in the popup and on the options page: not
// connected, connected with the made-up sites, a sending under way and what
// came of one (a site of each kind of outcome, `media-world.ts`), the kept
// answers, a check under way, a sending that did not finish, and the sending
// by itself, with sites that wait for it.
import { By } from "selenium-webdriver";
import { button, connect } from "../../tests/e2e/pages.ts";
import { MADE_UP_SITES, signInAddress, TOKEN } from "./media-world.ts";
import type { Scene, State } from "./scene.ts";

const tool = "media-toolkit";

/** Longer than any picture takes: a check or a sending stays under way. */
const FOREVER = 10 * 60_000;

/** Sign the browser in to each made-up site that it is signed in to. */
async function signIn({ driver, waitFor }: Scene): Promise<void> {
  for (const { listed, signedIn } of MADE_UP_SITES) {
    if (!signedIn) continue;
    await driver.get(signInAddress(listed.site));
    await waitFor(
      By.xpath(`//p[text()='Signed in to ${listed.site}.']`),
      `The sign-in page of ${listed.site}`,
    );
  }
}

/** Wait until the page open in the current tab says how the app stands. */
async function told({ driver, waitUntil }: Scene): Promise<void> {
  await waitUntil(async () => {
    const [output] = await driver.findElements(By.css("output"));
    const said = output ? await output.getText() : "";
    return said !== "" && said !== "Asking the app…";
  }, "Saying how the app stands");
}

async function openPopup(scene: Scene): Promise<void> {
  await scene.driver.get(scene.page("popup.html"));
  await told(scene);
}

async function openOptions(scene: Scene): Promise<void> {
  await scene.driver.get(scene.page("options.html"));
  await told(scene);
}

/** Keep the stand-in app's address and token, as connecting keeps them. */
async function keepConnection(scene: Scene): Promise<void> {
  await scene.keep({
    "mediaToolkit.address": scene.app.url,
    "mediaToolkit.token": TOKEN,
  });
}

/** Wait until the options page lists the made-up sites. */
async function listed({ waitFor }: Scene): Promise<void> {
  await waitFor(
    By.xpath("//li[.//label[text()='clips.example']]"),
    "The row of clips.example",
  );
}

/** Connect the options page to the stand-in app with its form, as the owner does. */
async function connectOptions(scene: Scene): Promise<void> {
  await openOptions(scene);
  await connect(scene.driver, scene.app.url, TOKEN);
  await listed(scene);
}

/** What came of the sending, once it is through. */
async function cameOf(scene: Scene, sites: string): Promise<void> {
  await scene.waitUntil(
    async () => {
      const [list] = await scene.driver.findElements(
        By.css("[aria-label='What came of it']"),
      );
      return list !== undefined && (await list.getText()).startsWith(sites);
    },
    `What came of sending ${sites}`,
    90_000,
  );
}

/** Send every site the app wants from the options page, and wait for what came of it. */
async function sendAll(scene: Scene): Promise<void> {
  await button(scene.driver, "Send sessions").click();
  await cameOf(scene, "clips.example");
}

/**
 * Send one site from its row of the options page, which gives the extension
 * leave to read it, and wait for what came of it.
 */
async function sendOne(scene: Scene, site: string): Promise<void> {
  await scene.driver.findElement(By.css(`button[aria-label='Send ${site}']`)).click();
  await cameOf(scene, site);
}

/** Every site the app wants sent from the options page, and the page opened again. */
async function sentAndReopened(scene: Scene): Promise<void> {
  await signIn(scene);
  await connectOptions(scene);
  await sendAll(scene);
  await openOptions(scene);
  await listed(scene);
}

/**
 * A sending of clips.example and fans.example that was cut off once the app
 * had taken the first, as one that is left says: clips.example is sent from
 * the options page, which the app lists as taken since the sending began, and
 * the sending is then kept as begun and never through.
 */
async function keepUnfinished(scene: Scene): Promise<void> {
  await signIn(scene);
  await connectOptions(scene);
  const at = Date.now();
  await sendOne(scene, "clips.example");
  await scene.keep({
    "mediaToolkit.begun": { at, sites: ["clips.example", "fans.example"] },
    "mediaToolkit.lastSent": null,
  });
}

/**
 * Sending by itself is on, and four sites wait, each for something else: the
 * minute's rest, the app that was not there, a tab of the site to read a
 * value from, and the app that refused. Kept as the background script keeps
 * it, which goes by the switch only once it is told, and so sends none.
 */
async function keepWaiting(scene: Scene): Promise<void> {
  const now = Date.now();
  const waits = (site: string, why: object) => ({
    since: now - 12 * 60_000,
    changes: null,
    held: { at: now - 11 * 60_000, why: { site, ...why } },
  });
  await scene.keep({
    "mediaToolkit.sendOnChange": true,
    "mediaToolkit.toSend": {
      "clips.example": {
        since: now,
        changes: { first: now, last: now },
        held: null,
      },
      "fans.example": waits("fans.example", {
        kind: "problem",
        problem: { kind: "unreachable" },
      }),
      "radio.example": waits("radio.example", {
        kind: "noPage",
        missing: ["listenerKey"],
        read: false,
        container: null,
      }),
      "forum.example": waits("forum.example", {
        kind: "refused",
        detail: "forum.example is paused in the app.",
      }),
    },
  });
}

/** The line of the sending that did not finish, once it says what the app took. */
const unfinishedSaid = (scene: Scene) =>
  scene.waitFor(
    By.xpath(
      "//*[starts-with(normalize-space(), 'The last sending did not finish')]" +
        "[contains(., 'The app took clips.example')]",
    ),
    "The sending that did not finish, and what the app took of it,",
  );

export const MEDIA_TOOLKIT_STATES: State[] = [
  { tool, name: "not-connected", page: "popup", reach: openPopup },
  { tool, name: "not-connected", page: "options", reach: openOptions },
  {
    tool,
    name: "connected",
    page: "popup",
    reach: async (scene) => {
      await openPopup(scene);
      await keepConnection(scene);
      await openPopup(scene);
    },
  },
  { tool, name: "connected", page: "options", reach: connectOptions },
  {
    // The popup's sending under way: a site's check that the app takes long to answer.
    tool,
    name: "sending",
    page: "popup",
    reach: async (scene) => {
      await signIn(scene);
      await connectOptions(scene);
      await sendOne(scene, "clips.example");
      scene.app.checkAfter = FOREVER;
      await openPopup(scene);
      await button(scene.driver, "Send sessions").click();
      await scene.waitFor(By.xpath("//*[normalize-space()='Sending…']"), "Sending…");
    },
  },
  {
    // From the popup, which asks no leave: the sites never sent from the
    // options page have none.
    tool,
    name: "sent",
    page: "popup",
    reach: async (scene) => {
      await signIn(scene);
      await connectOptions(scene);
      for (const { listed } of MADE_UP_SITES) {
        const { site, wanted } = listed;
        if (wanted && site !== "boards.example" && site !== "radio.example")
          await sendOne(scene, site);
      }
      await openPopup(scene);
      await button(scene.driver, "Send sessions").click();
      await cameOf(scene, "clips.example");
    },
  },
  {
    tool,
    name: "sent",
    page: "options",
    reach: async (scene) => {
      await signIn(scene);
      await connectOptions(scene);
      await sendAll(scene);
    },
  },
  {
    tool,
    name: "kept-answers",
    page: "popup",
    reach: async (scene) => {
      await sentAndReopened(scene);
      await openPopup(scene);
    },
  },
  {
    // The answers each site's row keeps, and a check the app refused.
    tool,
    name: "kept-answers",
    page: "options",
    reach: async (scene) => {
      await sentAndReopened(scene);
      await scene.driver
        .findElement(By.css("button[aria-label='Check music.example']"))
        .click();
      await scene.waitFor(
        By.xpath("//*[starts-with(normalize-space(), 'Not checked: ')]"),
        "Why music.example was not checked",
      );
    },
  },
  {
    tool,
    name: "check-under-way",
    page: "options",
    reach: async (scene) => {
      await sentAndReopened(scene);
      scene.app.checkAfter = FOREVER;
      await scene.driver
        .findElement(By.css("button[aria-label='Check clips.example']"))
        .click();
      await scene.waitFor(
        By.xpath("//*[normalize-space()='Asking clips.example who is signed in…']"),
        "The check under way",
      );
    },
  },
  {
    tool,
    name: "unfinished",
    page: "popup",
    reach: async (scene) => {
      await keepUnfinished(scene);
      await openPopup(scene);
      await unfinishedSaid(scene);
    },
  },
  {
    tool,
    name: "unfinished",
    page: "options",
    reach: async (scene) => {
      await keepUnfinished(scene);
      await openOptions(scene);
      await listed(scene);
      await unfinishedSaid(scene);
    },
  },
  {
    tool,
    name: "sent-by-itself",
    page: "popup",
    reach: async (scene) => {
      await openPopup(scene);
      await keepConnection(scene);
      await scene.keep({
        "mediaToolkit.lastSent": {
          at: Date.now(),
          byItself: true,
          results: ["clips.example", "fans.example"].map((site) => ({
            site,
            kind: "sent",
            cookies: 2,
            missing: [],
            page: "unasked",
            saved: Date.now() / 1000,
            container: null,
            check: null,
          })),
        },
      });
      await openPopup(scene);
    },
  },
  {
    tool,
    name: "waiting",
    page: "options",
    reach: async (scene) => {
      await sentAndReopened(scene);
      await keepWaiting(scene);
      await openOptions(scene);
      await listed(scene);
      await scene.waitFor(
        By.xpath("//*[starts-with(normalize-space(), 'Its session changed')]"),
        "The sites that wait",
      );
    },
  },
];
