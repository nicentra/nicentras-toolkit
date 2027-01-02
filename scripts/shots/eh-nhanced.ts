// EH nHanced's states: its page of the options page with lists, scores
// and Transmission's settings, as it is and with its lists searched, and with
// qBittorrent's, connected and with a key it refuses; on the stand-in
// E-Hentai the query
// builder, the artists the site's API suggests, and a gallery's torrents with
// a line of each kind: a step under way, an end, and what stood in the way;
// the search's list in its views, with what its rows say, and the pop-up of a
// gallery's torrents, from the list and on the gallery's page; the marks of
// the galleries that were sent, are in the owner's library or are newer than
// what is there, in every view and on a gallery's page; and LANraragi's
// settings, connected and with an address that does not answer.
import { By, Key } from "selenium-webdriver";
import {
  FIRST,
  GALLERY,
  LIST_VIEWS,
  type ListView,
  LONG,
  SINGLE,
  OUTDATED,
  type StandInGallery,
  UPDATED,
} from "../../src/test/e-hentai.ts";
import { archive } from "../../src/test/lanraragi.ts";
import {
  EHENTAI,
  EXHENTAI,
  TRACKER,
  TRACKER_COOKIE,
} from "../../tests/e2e/e-hentai.ts";
import { button, field, inExtension, type } from "../../tests/e2e/pages.ts";
import type { Scene, State } from "./scene.ts";

const tool = "eh-nhanced";

/** Made-up lists, and how often each tag was searched. */
const KEPT = {
  "ehNhanced.artists": ["made-up artist", "stand-in artist", "artist of the tests"],
  "ehNhanced.content": [
    "f:glasses",
    "f:ponytail",
    "f:twintails",
    "m:beard",
    "m:glasses",
    "x:group",
    "p:original",
  ],
  "ehNhanced.formats": ["full color", "webtoon", "artbook"],
  "ehNhanced.languages": ["english", "japanese", "translated"],
  "ehNhanced.counts": {
    "f:glasses": 12,
    "f:ponytail": 3,
    "m:beard": 1,
    "o:full color": 7,
    "l:english": 20,
    "l:translated": 9,
  },
};

const USERNAME = "the owner";
const PASSWORD = "a made up password";

/** Transmission's settings, as the options page keeps them. */
function transmissionAt(url: string, password = PASSWORD) {
  return {
    "ehNhanced.transmission": {
      url,
      username: USERNAME,
      password,
      downloadDir: "/downloads/galleries",
    },
  };
}

/** A made-up API key of qBittorrent's. */
const KEY = "a made up key";

/** qBittorrent chosen, with its settings, as the options page keeps them. */
function qbittorrentAt(url: string, apiKey = KEY) {
  return {
    "ehNhanced.torrentApp": "qbittorrent",
    "ehNhanced.qbittorrent": { url, apiKey, downloadDir: "/downloads/galleries" },
  };
}

/** A search with an artist, two tags and a word. */
const QUERY = 'a:"stand-in artist"$ f:glasses l:english "lighthouse"';
/** One with more tags than the sites take. */
const TOO_MUCH = `${QUERY} f:ponytail f:twintails m:beard m:glasses`;

/** The search, with a query typed, and the builder's button drawn. */
async function search(scene: Scene, host = EHENTAI, query = QUERY): Promise<void> {
  await scene.keep(KEPT);
  await scene.driver.get(`https://${host}/?f_search=${encodeURIComponent(query)}`);
  await scene.waitFor(By.id("nexh_qb_btn"), "The query builder's button");
}

async function builder(scene: Scene, host = EHENTAI, query = QUERY): Promise<void> {
  await search(scene, host, query);
  await scene.driver.findElement(By.id("nexh_qb_btn")).click();
  await scene.waitFor(By.css("dialog#nexh_panel[open]"), "The query builder");
}

/** Sign the owner in to who serves the torrents, the tracker and ExHentai, outside containers. */
async function signIn({ driver, page }: Scene): Promise<void> {
  await driver.get(page("popup.html"));
  for (const host of [TRACKER, EXHENTAI])
    await inExtension(
      driver,
      `await browser.cookies.set({
         url: "https://" + args[2] + "/", name: args[0], value: args[1],
         secure: true, storeId: "firefox-default",
       });`,
      TRACKER_COOKIE.name,
      TRACKER_COOKIE.value,
      host,
    );
}

/** The list of a search in a view of the site's, with its buttons drawn. */
async function list(
  scene: Scene,
  view: ListView,
  host: string = EHENTAI,
): Promise<void> {
  await scene.driver.get(`https://${host}/?inline_set=dm_${view}`);
  await scene.waitFor(By.css(".itg .nexh-send"), "The buttons of the list");
}

/** Click the button that sends what is called `what`, in the list or in the pop-up. */
const clickSend = (scene: Scene, what: string) =>
  scene.driver
    .findElement(By.css(`.nexh-send[aria-label="Send ${what} to Transmission"]`))
    .click();

/** The pop-up, with its torrents read. */
const picker = (scene: Scene) =>
  scene.waitFor(By.css("dialog#nexh_torrents[open] li"), "The pop-up's torrents");

/** Wait until something of a row, a gallery's page or the pop-up says `said`. */
const says = (scene: Scene, where: string, said: RegExp) =>
  scene.waitUntil(
    async () =>
      (
        await scene.driver.executeScript<string[]>(
          "return [...document.querySelectorAll(arguments[0])].map((line) => line.textContent);",
          `${where} .nexh-tr-status`,
        )
      ).some((line) => said.test(line)),
    `${where} saying ${said}`,
  );

/**
 * The list with a row of each kind: one whose torrent was added, one chosen
 * in the pop-up and under way, and one that could not be sent.
 */
async function listSaying(scene: Scene, view: ListView, host = EHENTAI): Promise<void> {
  await signIn(scene);
  await list(scene, view, host);
  const quick = await scene.transmission();
  const slow = await scene.transmission({ addAfter: 10 * 60_000 });
  const gone = await scene.transmission();
  await gone.close();
  await scene.keep(transmissionAt(quick.rpc));
  await clickSend(scene, SINGLE.title);
  await says(scene, ".nexh-row-status", /^Added as /);
  await scene.keep(transmissionAt(slow.rpc));
  await clickSend(scene, GALLERY.title);
  await picker(scene);
  await clickSend(scene, GALLERY.torrents[1].name);
  await says(scene, "#nexh_torrents", /^Adding to Transmission…$/);
  await scene.driver.switchTo().activeElement().sendKeys(Key.ESCAPE);
  await scene.keep(transmissionAt(gone.rpc));
  await clickSend(scene, OUTDATED.title);
  await picker(scene);
  await clickSend(scene, OUTDATED.torrents[0].name);
  await says(scene, "#nexh_torrents", /^Could not reach Transmission\.$/);
  await scene.driver.switchTo().activeElement().sendKeys(Key.ESCAPE);
}

const DAY = 86_400_000;

/** The library: a gallery of the list, and the first version of another. */
const LIBRARY = {
  "ehNhanced.library": {
    at: Date.now(),
    total: 2,
    told: 2,
    archives: [GALLERY, FIRST].map(({ gid, token }, at) => ({
      gid: String(gid),
      token,
      id: archive(at).arcid,
      first: String(gid),
      posted: gid === FIRST.gid ? Number(FIRST.posted) * 1_000 : null,
    })),
  },
  [`ehNhanced.version.${UPDATED.gid}`]: {
    first: String(FIRST.gid),
    posted: null,
    at: Date.now(),
  },
};

/** What is remembered of the galleries that were sent: today, yesterday, days ago, and long ago. */
const SENT = Object.fromEntries(
  (
    [
      [GALLERY, 0],
      [UPDATED, 1],
      [OUTDATED, 3],
      [LONG, 40],
    ] as [StandInGallery, number][]
  ).map(([{ gid }, days]) => [
    `ehNhanced.sent.${gid}`,
    { at: Date.now() - days * DAY },
  ]),
);

/** A mark of each kind, in the list: what was sent is said only where the library has nothing of it. */
async function marks(scene: Scene, view: ListView, host: string): Promise<void> {
  await list(scene, view, host);
  await scene.keep({ ...SENT, ...LIBRARY });
  for (const kind of ["have", "newer", "sent"])
    await scene.waitFor(By.css(`.nexh-mark-${kind}`), `A mark "${kind}"`);
}

/** The mark beside the title of a gallery's own page. */
async function markOfGallery(
  scene: Scene,
  host: string,
  { gid, token }: StandInGallery,
): Promise<void> {
  await scene.driver.get(`https://${host}/g/${gid}/${token}/`);
  await scene.keep({ ...SENT, ...LIBRARY });
  await scene.waitFor(
    By.css(".nexh-mark-have, .nexh-mark-newer"),
    "The gallery's mark",
  );
}

/** The sites, and what a state's name ends in on each. */
const SITES = [
  [EHENTAI, ""],
  [EXHENTAI, "-exhentai"],
] as const;

/** The views, as the site names them. */
const VIEW_NAMES: Record<ListView, string> = {
  m: "minimal",
  p: "minimal-plus",
  l: "compact",
  e: "extended",
  t: "thumbnail",
};

/** The pop-up of a gallery with several torrents, opened from its row. */
async function pickerOfList(scene: Scene, host = EHENTAI): Promise<void> {
  await list(scene, "l", host);
  await clickSend(scene, GALLERY.title);
  await picker(scene);
}

/**
 * The pop-up on the page of a gallery with an outdated torrent, the newest
 * sent, as its line says.
 */
async function pickerOfGallery(scene: Scene, host = EHENTAI): Promise<void> {
  await signIn(scene);
  await scene.driver.get(`https://${host}/g/${UPDATED.gid}/${UPDATED.token}/`);
  await scene.waitFor(By.id("nexh_gear"), "The gear");
  await scene.keep(transmissionAt((await scene.transmission()).rpc));
  await scene.driver.findElement(By.partialLinkText("Torrent Download")).click();
  await picker(scene);
  await clickSend(scene, UPDATED.torrents[0].name);
  await says(scene, "#nexh_torrents", /^Added as /);
}

/**
 * A gallery's torrents, after the first torrent's button was clicked with
 * Transmission at `first` and the second's with Transmission at `second`,
 * each line saying what is `said`.
 */
async function torrents(
  scene: Scene,
  [first, second]: [Record<string, unknown>, Record<string, unknown>],
  said: [RegExp, RegExp],
  host = EHENTAI,
): Promise<void> {
  const { driver } = scene;
  await signIn(scene);
  await driver.get(
    `https://${host}/gallerytorrents.php?gid=${GALLERY.gid}&t=${GALLERY.token}`,
  );
  const buttons = By.css("input.nexh-tr-btn");
  const lines = By.css(".nexh-tr-status");
  await scene.waitUntil(
    async () => (await driver.findElements(buttons)).length === 2,
    "The torrents' buttons",
  );
  for (const [at, settings] of [first, second].entries()) {
    await scene.keep(settings);
    await (await driver.findElements(buttons))[at]?.click();
    await scene.waitUntil(
      async () => {
        const line = (await driver.findElements(lines))[at];
        return said[at]?.test((await line?.getText()) ?? "") ?? false;
      },
      `The line of torrent ${at + 1} saying ${said[at]}`,
      60_000,
    );
  }
}

/** The first torrent sent with a wrong password; the second where nothing answers. */
async function torrentsFailed(scene: Scene, host: string): Promise<void> {
  const guarded = await scene.transmission({
    username: USERNAME,
    password: PASSWORD,
  });
  const gone = await scene.transmission();
  await gone.close();
  await torrents(
    scene,
    [transmissionAt(guarded.rpc, "not the password"), transmissionAt(gone.rpc)],
    [
      /^Transmission rejected the username or password\.$/,
      /^Could not reach Transmission\.$/,
    ],
    host,
  );
}

/** The tool's page of the options page, with the lists and the settings of `app` kept. */
async function optionsPage(
  scene: Scene,
  app: Record<string, unknown> = transmissionAt(
    "http://127.0.0.1:9091/transmission/rpc",
  ),
): Promise<void> {
  await scene.driver.get(scene.page("options.html#eh-nhanced"));
  await scene.keep({
    ...KEPT,
    ...app,
    ...SENT,
  });
  await scene.driver.navigate().refresh();
  await scene.waitFor(
    By.xpath("//h3[normalize-space()='Content (7)']"),
    "The list of content tags",
  );
}

/** The tool's page with qBittorrent chosen, and its connection tested, which says what is `said`. */
async function qbittorrent(scene: Scene, apiKey: string, said: string): Promise<void> {
  const { driver } = scene;
  const { url } = await scene.qbittorrent({ apiKey: KEY });
  await optionsPage(scene, qbittorrentAt(url, apiKey));
  await scene.waitFor(
    By.xpath("//label[normalize-space()='API key']"),
    "qBittorrent's settings",
  );
  // The first of the page's: LANraragi's is below.
  await button(driver, "Test connection").click();
  await scene.waitFor(
    By.xpath(`//span[starts-with(normalize-space(), "${said}")]`),
    `The group saying "${said}"`,
  );
}

/**
 * The tool's page with the connection to LANraragi at `url` tested, which
 * says what is `said`. It is not set in the other states of the page.
 */
async function lanraragi(scene: Scene, url: string, said: string): Promise<void> {
  const { driver } = scene;
  await optionsPage(scene);
  await scene.waitFor(
    By.xpath("//label[normalize-space()='Address']"),
    "LANraragi's settings",
  );
  await type(driver, field(driver, "Address"), url);
  await driver
    .findElement(
      By.xpath(
        "//label[normalize-space()='API key']/following::button[normalize-space()='Test connection'][1]",
      ),
    )
    .click();
  await scene.waitFor(
    By.xpath(`//span[starts-with(normalize-space(), "${said}")]`),
    `LANraragi's group saying "${said}"`,
  );
}

/** A library of 412 archives, seven of which tell no gallery. */
const MANY = Array.from({ length: 412 }, (_, at) =>
  archive(
    at,
    at < 405 ? { tags: `source:e-hentai.org/g/${1_000_000 + at}/0a1b2c3d4e` } : {},
  ),
);

export const EH_NHANCED_STATES: State[] = [
  { tool, name: "page", page: "options", reach: (scene) => optionsPage(scene) },
  {
    tool,
    name: "qbittorrent",
    page: "options",
    reach: (scene) => qbittorrent(scene, KEY, "Connected to qBittorrent"),
  },
  {
    tool,
    name: "qbittorrent-refused",
    page: "options",
    reach: (scene) =>
      qbittorrent(scene, "another made up key", "qBittorrent refused the API key."),
  },
  {
    tool,
    name: "lanraragi",
    page: "options",
    reach: async (scene) =>
      lanraragi(
        scene,
        (await scene.lanraragi({ archives: MANY })).url,
        "Connected to LANraragi",
      ),
  },
  {
    tool,
    name: "lanraragi-gone",
    page: "options",
    reach: async (scene) => {
      const gone = await scene.lanraragi();
      await gone.close();
      await lanraragi(scene, gone.url, "Could not reach LANraragi.");
    },
  },
  {
    tool,
    name: "search",
    page: "options",
    reach: async (scene) => {
      await optionsPage(scene);
      await type(
        scene.driver,
        scene.driver.findElement(By.css("input[aria-label='Filter the settings']")),
        "glass",
      );
      await scene.waitUntil(
        async () =>
          (await scene.driver.findElements(By.xpath("//h3[not(ancestor::*[@hidden])]")))
            .length === 1,
        "The content tags found, and nothing else",
      );
    },
  },
  { tool, name: "builder", page: "site", reach: (scene) => builder(scene) },
  {
    // Past the site's limit, which the count under the query says.
    tool,
    name: "builder-over",
    page: "site",
    reach: (scene) => builder(scene, EHENTAI, TOO_MUCH),
  },
  {
    tool,
    name: "builder-over-exhentai",
    page: "site",
    reach: (scene) => builder(scene, EXHENTAI, TOO_MUCH),
  },
  {
    tool,
    name: "artist-suggestions",
    page: "site",
    reach: async (scene) => {
      await builder(scene);
      await scene.driver
        .findElement(By.css('input[aria-label="Other artist…"]'))
        .sendKeys("ar");
      await scene.waitFor(
        By.css('dialog#nexh_panel [role="listbox"]:not([hidden]) [role="option"]'),
        "The artists the API suggests",
      );
    },
  },
  {
    // The first torrent added and renamed; the second under way, as
    // Transmission takes its time to add it.
    tool,
    name: "torrents-sent",
    page: "site",
    reach: async (scene) => {
      const quick = await scene.transmission({
        username: USERNAME,
        password: PASSWORD,
      });
      const slow = await scene.transmission({
        username: USERNAME,
        password: PASSWORD,
        addAfter: 10 * 60_000,
      });
      await torrents(
        scene,
        [transmissionAt(quick.rpc), transmissionAt(slow.rpc)],
        [/^Added as /, /^Adding to Transmission…$/],
      );
    },
  },
  {
    tool,
    name: "torrents-failed",
    page: "site",
    reach: (scene) => torrentsFailed(scene, EHENTAI),
  },
  {
    tool,
    name: "torrents-failed-exhentai",
    page: "site",
    reach: (scene) => torrentsFailed(scene, EXHENTAI),
  },
  // The list in the views that differ, each with what its rows say.
  ...(
    [
      ["list-minimal", "m", EHENTAI],
      ["list-compact", "l", EHENTAI],
      ["list-compact-exhentai", "l", EXHENTAI],
      ["list-extended", "e", EHENTAI],
      ["list-thumbnail", "t", EHENTAI],
      ["list-thumbnail-exhentai", "t", EXHENTAI],
    ] as const
  ).map(([name, view, host]): State => ({
    tool,
    name,
    page: "site",
    reach: (scene) => listSaying(scene, view, host),
  })),
  // The marks, in every view and on a gallery's page, on both sites.
  ...SITES.flatMap(([host, at]): State[] => [
    ...LIST_VIEWS.map((view): State => ({
      tool,
      name: `marks-${VIEW_NAMES[view]}${at}`,
      page: "site",
      reach: (scene) => marks(scene, view, host),
    })),
    {
      tool,
      name: `marks-gallery${at}`,
      page: "site",
      reach: (scene) => markOfGallery(scene, host, UPDATED),
    },
    {
      tool,
      name: `marks-gallery-have${at}`,
      page: "site",
      reach: (scene) => markOfGallery(scene, host, GALLERY),
    },
  ]),
  {
    tool,
    name: "picker-list",
    page: "site",
    reach: (scene) => pickerOfList(scene),
  },
  {
    tool,
    name: "picker-list-exhentai",
    page: "site",
    reach: (scene) => pickerOfList(scene, EXHENTAI),
  },
  {
    tool,
    name: "picker-gallery",
    page: "site",
    reach: (scene) => pickerOfGallery(scene),
  },
  {
    tool,
    name: "picker-gallery-exhentai",
    page: "site",
    reach: (scene) => pickerOfGallery(scene, EXHENTAI),
  },
  {
    // The pop-up closed again: the page says what came of it.
    tool,
    name: "gallery-sent",
    page: "site",
    reach: async (scene) => {
      await pickerOfGallery(scene);
      await scene.driver.switchTo().activeElement().sendKeys(Key.ESCAPE);
    },
  },
];
