import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { fakeMediaToolkit, tokenRefused } from "../../test/fake-media-toolkit";
import { browserTabs, type Look, type OpenTab, overTime } from "../../test/tabs";
import { leaveFor } from "./address";
import type { Checked, ListedSite } from "./app";
import { AWAKE_EVERY, check, type SiteResult, send, sites, unfinished } from "./send";
import { PAGE_TIME } from "./session";
import * as settings from "./settings";
import { originsFor } from "./sites";
import {
  answerWords,
  checkWords,
  problemWords,
  resultWords,
  unfinishedWords,
  when,
} from "./words";

const ADDRESS = "http://127.0.0.1:8000";
const TOKEN = "the token of the test";
const COOKIE_VALUE = "the session cookie of the test";
const PAGE_VALUE = "the page value of the test";

const onlyfans: ListedSite = {
  site: "onlyfans.com",
  wanted: true,
  saved: null,
  storage: ["bcTokenSha"],
  missing: [],
  checks: true,
};
const patreon: ListedSite = {
  site: "patreon.com",
  wanted: true,
  saved: 1796378400,
  storage: [],
  missing: [],
  checks: false,
};
const youtube: ListedSite = {
  site: "youtube.com",
  wanted: false,
  saved: null,
  storage: [],
  missing: [],
  checks: false,
};

const WORK = "firefox-container-2";

function cookie(
  name: string,
  domain: string,
  storeId = "firefox-default",
): Browser.cookies.Cookie {
  return {
    name,
    value: COOKIE_VALUE,
    domain,
    storeId,
    session: false,
    hostOnly: !domain.startsWith("."),
    expirationDate: 1797242400,
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "lax",
  };
}

/** The browser lets the extension call the app, and read the sites of `leave`. */
function leaveGiven(leave: string[] = []) {
  const granted = [...leaveFor(ADDRESS), ...leave.flatMap(originsFor)];
  vi.spyOn(promised.permissions, "contains").mockImplementation(
    async ({ origins = [] }) => origins.every((origin) => granted.includes(origin)),
  );
}

/**
 * The browser: the sites the extension may read, its containers, the sites'
 * cookies in each store and their open tabs (in the default store unless a
 * tab says another).
 */
function browserHas({
  leave,
  containers = [],
  cookies = [],
  tabs = [],
  own,
}: {
  leave: string[];
  containers?: { cookieStoreId: string; name: string }[];
  cookies?: Browser.cookies.Cookie[];
  tabs?: OpenTab[];
  /** What the tab the extension opens for a page shows. */
  own?: (address: string, store: string) => Look[];
}) {
  vi.spyOn(promised.contextualIdentities, "query").mockResolvedValue(containers);
  leaveGiven(leave);
  const getAll = vi
    .spyOn(promised.cookies, "getAll")
    .mockImplementation(async ({ domain = "", storeId }) =>
      cookies.filter(
        (c) => c.storeId === storeId && c.domain.replace(/^\./, "").endsWith(domain),
      ),
    );
  // Each page has a value of its own store, the one the extension opens too,
  // unless the test says what that one shows.
  const valueIn = (store = "firefox-default") =>
    store === "firefox-default" ? PAGE_VALUE : `${PAGE_VALUE} in ${store}`;
  const opened = browserTabs({
    open: tabs.map((tab) => ({
      ...tab,
      values: { bcTokenSha: valueIn(tab.cookieStoreId) },
    })),
    own:
      own ??
      ((url, store): Look[] => [
        { url, status: "complete", values: { bcTokenSha: valueIn(store) } },
      ]),
  });
  return { getAll, opened };
}

function said(results: SiteResult[]): Record<string, string[]> {
  return Object.fromEntries(results.map((r) => [r.site, resultWords(r, ADDRESS)]));
}

beforeEach(async () => {
  await settings.address.setValue(ADDRESS);
  await settings.token.setValue(TOKEN);
  leaveGiven();
});

describe("Send sessions", () => {
  it("sends every wanted site the extension may read, one request each, with the token", async () => {
    const app = fakeMediaToolkit({
      token: TOKEN,
      sites: [onlyfans, patreon, youtube],
      checks: {
        "onlyfans.com": { signedIn: true, as: "the account of the test", detail: null },
      },
    });
    browserHas({
      leave: ["onlyfans.com", "youtube.com"],
      cookies: [
        cookie("sess", "onlyfans.com"),
        cookie("__cf_bm", ".onlyfans.com"),
        cookie("SID", ".youtube.com"),
      ],
      tabs: [{ id: 7, url: "https://onlyfans.com/" }],
    });

    const report = await send();

    expect(report.kind).toBe("done");
    expect(report.kind === "done" && said(report.value)).toEqual({
      "onlyfans.com": ["Sent 2 cookies.", "Signed in as the account of the test."],
      "patreon.com": [
        "No leave to read patreon.com yet: send it from the options page, which asks for it.",
      ],
    });
    const puts = app.arrived.filter((arrival) => arrival.method === "PUT");
    expect(puts).toEqual([
      {
        method: "PUT",
        path: "/api/extension/sessions/onlyfans.com",
        authorization: `Bearer ${TOKEN}`,
        body: {
          userAgent: navigator.userAgent,
          cookies: [
            expect.objectContaining({
              name: "sess",
              domain: "onlyfans.com",
              hostOnly: true,
            }),
            expect.objectContaining({
              name: "__cf_bm",
              domain: ".onlyfans.com",
              hostOnly: false,
            }),
          ],
          storage: { bcTokenSha: PAGE_VALUE },
        },
      },
    ]);
  });

  it("sends nothing for a site that is not signed in to in the browser", async () => {
    const app = fakeMediaToolkit({ token: TOKEN, sites: [patreon] });
    browserHas({ leave: ["patreon.com"], cookies: [] });

    const report = await send();

    expect(report.kind === "done" && said(report.value)).toEqual({
      "patreon.com": [
        "Not signed in to patreon.com in this browser: nothing was sent.",
      ],
    });
    expect(app.sessions().size).toBe(0);
  });

  it.each<{ case: string; own: (url: string) => Look[]; words: string }>([
    {
      case: "its page was read and has none",
      own: (url) => [{ url, status: "complete", values: {} }],
      words:
        "The page of onlyfans.com has no bcTokenSha: sign in there, then send again.",
    },
    {
      case: "its page did not load",
      own: (url) => [{ url, status: "complete", values: null }],
      words:
        "The page of onlyfans.com could not be read for bcTokenSha, as it did not load: open onlyfans.com in a tab and send again.",
    },
    {
      case: "its page led to another site",
      own: () => [{ url: undefined, status: "complete", values: null }],
      words:
        "The page of onlyfans.com could not be read for bcTokenSha, as it led to another site: open onlyfans.com in a tab and send again.",
    },
    {
      case: "its page did not load in time",
      own: (url) => [{ url, status: "loading", values: null }],
      words:
        "The page of onlyfans.com could not be read for bcTokenSha, as it did not load in time: open onlyfans.com in a tab and send again.",
    },
  ])(
    "says what the app misses of a site's page where $case",
    async ({ own, words }) => {
      const app = fakeMediaToolkit({
        token: TOKEN,
        sites: [{ ...onlyfans, checks: false }],
      });
      const { opened } = browserHas({
        leave: ["onlyfans.com"],
        cookies: [cookie("sess", "onlyfans.com")],
        own,
      });

      const { value: report } = await overTime(() => send());

      expect(report.kind === "done" && said(report.value)).toEqual({
        "onlyfans.com": ["Sent 1 cookie.", words],
      });
      // The session went without the value, and the tab opened for it is closed.
      expect(app.sessions().get("onlyfans.com")).toMatchObject({ storage: {} });
      expect(opened.ownOpen()).toBe(false);
    },
  );

  it("shows the app's reason where it refuses a session, and where it cannot check one", async () => {
    fakeMediaToolkit({
      token: TOKEN,
      sites: [onlyfans, patreon],
      answers: {
        "PUT /api/extension/sessions/patreon.com": () =>
          Response.json(
            { detail: "The sites setting is fixed by the environment." },
            { status: 400 },
          ),
      },
    });
    browserHas({
      leave: ["onlyfans.com", "patreon.com"],
      cookies: [cookie("sess", "onlyfans.com"), cookie("session_id", ".patreon.com")],
      tabs: [{ id: 7, url: "https://onlyfans.com/" }],
    });

    const report = await send();

    expect(report.kind === "done" && said(report.value)).toEqual({
      "onlyfans.com": [
        "Sent 1 cookie.",
        "Not checked: The app cannot check this site.",
      ],
      "patreon.com": ["Refused: The sites setting is fixed by the environment."],
    });
  });

  it("sends a site the app does not list, by the name typed", async () => {
    const app = fakeMediaToolkit({ token: TOKEN, sites: [onlyfans] });
    browserHas({ leave: ["example.com"], cookies: [cookie("id", "example.com")] });

    const report = await send(["example.com"]);

    expect(report.kind === "done" && said(report.value)).toEqual({
      "example.com": ["Sent 1 cookie."],
    });
    expect(app.sessions().get("example.com")).toMatchObject({ storage: {} });
  });

  it("sends the session of a site signed in to in a container, and says which", async () => {
    const app = fakeMediaToolkit({
      token: TOKEN,
      sites: [{ ...onlyfans, checks: false }],
    });
    browserHas({
      leave: ["onlyfans.com"],
      containers: [{ cookieStoreId: WORK, name: "Work" }],
      cookies: [cookie("sess", "onlyfans.com", WORK)],
      tabs: [
        { id: 7, url: "https://onlyfans.com/" },
        { id: 8, url: "https://onlyfans.com/", cookieStoreId: WORK },
      ],
    });

    const report = await send();

    expect(report.kind === "done" && said(report.value)).toEqual({
      "onlyfans.com": [`Sent 1 cookie, read from the container "Work".`],
    });
    // The page's value is the container's tab's, not the default store's.
    expect(app.sessions().get("onlyfans.com")).toMatchObject({
      cookies: [expect.objectContaining({ name: "sess" })],
      storage: { bcTokenSha: `${PAGE_VALUE} in ${WORK}` },
    });
  });

  it("reads the page in the container it read the site from, and says that container where it could not", async () => {
    const app = fakeMediaToolkit({
      token: TOKEN,
      sites: [{ ...onlyfans, checks: false }],
    });
    const { opened } = browserHas({
      leave: ["onlyfans.com"],
      containers: [{ cookieStoreId: WORK, name: "Work" }],
      cookies: [cookie("sess", "onlyfans.com", WORK)],
      // A tab of no container is no page of the container's account.
      tabs: [{ id: 7, url: "https://onlyfans.com/" }],
    });

    const read = await send();

    expect(read.kind === "done" && said(read.value)).toEqual({
      "onlyfans.com": [`Sent 1 cookie, read from the container "Work".`],
    });
    expect(opened.create).toHaveBeenCalledWith(
      expect.objectContaining({ cookieStoreId: WORK }),
    );
    expect(app.sessions().get("onlyfans.com")).toMatchObject({
      storage: { bcTokenSha: `${PAGE_VALUE} in ${WORK}` },
    });

    browserHas({
      leave: ["onlyfans.com"],
      containers: [{ cookieStoreId: WORK, name: "Work" }],
      cookies: [cookie("sess", "onlyfans.com", WORK)],
      own: (url) => [{ url, status: "complete", values: null }],
    });
    const { value: unread } = await overTime(() => send());
    expect(unread.kind === "done" && said(unread.value)).toEqual({
      "onlyfans.com": [
        `Sent 1 cookie, read from the container "Work".`,
        `The page of onlyfans.com in the container "Work" could not be read for bcTokenSha, as it did not load: open onlyfans.com in a tab of the container "Work" and send again.`,
      ],
    });
  });

  it("sends the store chosen for a site where more than one has its cookies, and the default one until one is chosen", async () => {
    const app = fakeMediaToolkit({ token: TOKEN, sites: [patreon] });
    browserHas({
      leave: ["patreon.com"],
      containers: [{ cookieStoreId: WORK, name: "Work" }],
      cookies: [
        cookie("default_session", ".patreon.com"),
        cookie("work_session", ".patreon.com", WORK),
      ],
    });

    const before = await send();
    expect(before.kind === "done" && said(before.value)).toEqual({
      "patreon.com": ["Sent 1 cookie."],
    });
    expect(app.sessions().get("patreon.com")).toMatchObject({
      cookies: [expect.objectContaining({ name: "default_session" })],
    });

    await settings.chosenStores.setValue({ "patreon.com": WORK });
    const after = await send();
    expect(after.kind === "done" && said(after.value)).toEqual({
      "patreon.com": [`Sent 1 cookie, read from the container "Work".`],
    });
    expect(app.sessions().get("patreon.com")).toMatchObject({
      cookies: [expect.objectContaining({ name: "work_session" })],
    });
  });

  it("reads and sends nothing where the app does not take the token", async () => {
    const app = fakeMediaToolkit({ token: "another token", sites: [onlyfans] });
    const { getAll } = browserHas({
      leave: ["onlyfans.com"],
      cookies: [cookie("sess", "onlyfans.com")],
    });

    const report = await send();

    expect(
      report.kind === "problem" && problemWords(report.problem, report.address),
    ).toBe("The app did not take the token: That is not the token of this app.");
    expect(getAll).not.toHaveBeenCalled();
    expect(app.arrived.map((arrival) => arrival.path)).toEqual([
      "/api/extension/hello",
    ]);
  });

  it("asks nothing of the app before it has a token", async () => {
    await settings.token.setValue("");
    const app = fakeMediaToolkit({ token: TOKEN });

    const report = await send();

    expect(
      report.kind === "problem" && problemWords(report.problem, report.address),
    ).toBe("Not connected yet: give the app's address and token in the options.");
    expect(app.arrived).toEqual([]);
  });

  it("asks nothing of an app that Firefox does not let the extension reach, and says so", async () => {
    await settings.address.setValue("https://media-toolkit.example");
    const app = fakeMediaToolkit({ token: TOKEN, sites: [onlyfans] });

    const report = await send();

    expect(
      report.kind === "problem" && problemWords(report.problem, report.address),
    ).toBe(
      'Firefox does not let the extension reach https://media-toolkit.example yet: click "Connect" on the options page, which asks for it.',
    );
    expect(app.arrived).toEqual([]);
  });

  it("keeps what came of it, and no value of a session", async () => {
    fakeMediaToolkit({ token: TOKEN, sites: [onlyfans] });
    browserHas({
      leave: ["onlyfans.com"],
      cookies: [cookie("sess", "onlyfans.com")],
      tabs: [{ id: 7, url: "https://onlyfans.com/" }],
    });

    await send();

    const kept = JSON.stringify(await fakeBrowser.storage.local.get(null));
    expect(kept).not.toContain(COOKIE_VALUE);
    expect(kept).not.toContain(PAGE_VALUE);
    expect(await settings.lastSent.getValue()).toMatchObject({
      results: [{ site: "onlyfans.com", kind: "sent", cookies: 1 }],
    });
  });
});

it("lists the app's sites with whether the extension may read each, and which stores have the cookies of those it may", async () => {
  await settings.chosenStores.setValue({ "youtube.com": WORK });
  fakeMediaToolkit({ token: TOKEN, sites: [onlyfans, youtube] });
  browserHas({
    leave: ["youtube.com"],
    containers: [{ cookieStoreId: WORK, name: "Work" }],
    cookies: [
      cookie("SID", ".youtube.com"),
      cookie("SID", ".youtube.com", WORK),
      cookie("sess", "onlyfans.com"),
    ],
  });

  const report = await sites();

  expect(
    report.kind === "done" &&
      report.value.map(({ site, leave, stores }) => ({ site, leave, stores })),
  ).toEqual([
    // Without leave, nothing of the site is read.
    { site: "onlyfans.com", leave: false, stores: null },
    {
      site: "youtube.com",
      leave: true,
      stores: {
        having: [
          { id: "firefox-default", container: null },
          { id: WORK, container: "Work" },
        ],
        read: { id: WORK, container: "Work" },
        passedOver: null,
      },
    },
  ]);
  // What is listed holds nothing of a cookie.
  expect(JSON.stringify(report)).not.toContain(COOKIE_VALUE);
});

describe("Check", () => {
  const NOW = Date.UTC(2026, 11, 4, 9, 30);
  const EARLIER = { signedIn: true, as: "the account of before", detail: null, at: 1 };

  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
  });

  it.each<[Checked, string, string]>([
    [
      { signedIn: true, as: "the account of the test", detail: null },
      "Signed in as the account of the test.",
      "Signed in as the account of the test, asked just then.",
    ],
    [
      { signedIn: false, as: null, detail: "The session has run out." },
      "Not signed in: The session has run out.",
      "Not signed in, asked just then: The session has run out.",
    ],
    [
      { signedIn: null, as: null, detail: "No answer in time." },
      "Could not tell who is signed in: No answer in time.",
      "Could not tell who is signed in, asked just then: No answer in time.",
    ],
  ])(
    "asks the app with the token alone, says and keeps %j",
    async (checked, said, row) => {
      const app = fakeMediaToolkit({
        token: TOKEN,
        checks: { "onlyfans.com": checked },
      });
      const { getAll } = browserHas({ leave: ["onlyfans.com"] });

      const report = await check("onlyfans.com");

      const value = report.kind === "done" ? report.value : null;
      expect(value && checkWords(value, ADDRESS)).toBe(said);
      expect(app.arrived.at(-1)).toEqual({
        method: "POST",
        path: "/api/extension/sessions/onlyfans.com/check",
        authorization: `Bearer ${TOKEN}`,
        body: undefined,
      });
      // A check reads nothing of the browser and sends no session.
      expect(getAll).not.toHaveBeenCalled();
      expect(app.sessions().size).toBe(0);
      const kept = await settings.answers.getValue();
      expect(kept).toEqual({ "onlyfans.com": { ...checked, at: NOW } });
      expect(answerWords(kept["onlyfans.com"] as Checked, "just then")).toBe(row);
    },
  );

  it("says why the app did not check, and keeps the answer there was where the app lists a session of the site", async () => {
    await settings.answers.setValue({ "onlyfans.com": EARLIER });
    fakeMediaToolkit({ token: TOKEN, sites: [{ ...onlyfans, saved: patreon.saved }] });

    const report = await check("onlyfans.com");

    expect(report.kind === "done" && checkWords(report.value, ADDRESS)).toBe(
      "Not checked: The app cannot check this site.",
    );
    expect(await settings.answers.getValue()).toEqual({ "onlyfans.com": EARLIER });
  });

  it("clears the answer of a site after a check the app refused, where the app lists it without a session", async () => {
    await settings.answers.setValue({
      "onlyfans.com": EARLIER,
      "patreon.com": EARLIER,
    });
    const app = fakeMediaToolkit({
      token: TOKEN,
      // Its session was deleted in the app: the app keeps none of onlyfans.com.
      sites: [onlyfans, patreon],
      answers: {
        "POST /api/extension/sessions/onlyfans.com/check": () =>
          Response.json(
            { detail: "Words the extension does not read." },
            { status: 409 },
          ),
      },
    });

    const report = await check("onlyfans.com");

    expect(report.kind === "done" && checkWords(report.value, ADDRESS)).toBe(
      "Not checked: Words the extension does not read.",
    );
    // By the app's list, not by the words of its refusal.
    expect(app.arrived.at(-1)?.path).toBe("/api/extension/sites");
    expect(await settings.answers.getValue()).toEqual({ "patreon.com": EARLIER });
  });

  it("clears the answer of a site the app lists without a session, and keeps one the app lists with a session", async () => {
    await settings.answers.setValue({
      "onlyfans.com": EARLIER,
      "patreon.com": EARLIER,
      // Not listed by the app at all: nothing is known of its session.
      "example.com": EARLIER,
    });
    fakeMediaToolkit({ token: TOKEN, sites: [onlyfans, patreon] });
    browserHas({ leave: [] });

    const report = await sites();

    expect(report.kind).toBe("done");
    expect(await settings.answers.getValue()).toEqual({
      "patreon.com": EARLIER,
      "example.com": EARLIER,
    });
  });

  it("keeps an answer that was asked after the sites were", async () => {
    // As a check that the app answered while the list was on its way.
    const later = { ...EARLIER, at: NOW + 1 };
    await settings.answers.setValue({ "onlyfans.com": later });
    fakeMediaToolkit({ token: TOKEN, sites: [onlyfans] });
    browserHas({ leave: [] });

    await sites();

    expect(await settings.answers.getValue()).toEqual({ "onlyfans.com": later });
  });

  it("keeps the answer of a site's new session once the app lists that session", async () => {
    fakeMediaToolkit({
      token: TOKEN,
      sites: [onlyfans],
      checks: {
        "onlyfans.com": { signedIn: true, as: "the account of the test", detail: null },
      },
    });
    browserHas({
      leave: ["onlyfans.com"],
      cookies: [cookie("sess", "onlyfans.com")],
      tabs: [{ id: 7, url: "https://onlyfans.com/" }],
    });

    await send();
    const report = await sites();

    // The app lists the session it got from the sending, which the answer is about.
    expect(report.kind === "done" && report.value[0]?.saved).toBe(NOW / 1000);
    expect(await settings.answers.getValue()).toEqual({
      "onlyfans.com": {
        signedIn: true,
        as: "the account of the test",
        detail: null,
        at: NOW,
      },
    });
  });

  it("says that the app did not take the token, and keeps nothing", async () => {
    await settings.answers.setValue({ "onlyfans.com": EARLIER });
    const app = fakeMediaToolkit({ token: "another token" });

    const report = await check("onlyfans.com");

    expect(
      report.kind === "problem" && problemWords(report.problem, report.address),
    ).toBe("The app did not take the token: That is not the token of this app.");
    expect(app.arrived.map((arrival) => arrival.path)).toEqual([
      "/api/extension/hello",
    ]);

    // Nor where the token stops being taken between the two requests.
    fakeMediaToolkit({
      token: TOKEN,
      answers: { "POST /api/extension/sessions/onlyfans.com/check": tokenRefused },
    });
    const late = await check("onlyfans.com");
    expect(late.kind === "done" && checkWords(late.value, ADDRESS)).toBe(
      "Not checked: The app did not take the token: That is not the token of this app.",
    );
    expect(await settings.answers.getValue()).toEqual({ "onlyfans.com": EARLIER });
  });

  it("has a sending replace the answer of a site it sent, or clear it where nothing was checked", async () => {
    await settings.answers.setValue({
      "onlyfans.com": EARLIER,
      "patreon.com": EARLIER,
      "youtube.com": EARLIER,
      "fansly.com": EARLIER,
    });
    fakeMediaToolkit({
      token: TOKEN,
      sites: [
        onlyfans,
        patreon,
        { ...youtube, wanted: true, checks: true, saved: patreon.saved },
        { ...youtube, site: "fansly.com" },
      ],
      checks: {
        "onlyfans.com": { signedIn: true, as: "the account of the test", detail: null },
      },
    });
    browserHas({
      leave: ["onlyfans.com", "patreon.com"],
      cookies: [cookie("sess", "onlyfans.com"), cookie("session_id", ".patreon.com")],
      tabs: [{ id: 7, url: "https://onlyfans.com/" }],
    });

    await send();

    // onlyfans.com is checked again, patreon.com cannot be, and youtube.com
    // was not sent (no leave): its session is the one its answer is about.
    // fansly.com was not sent either, and the app keeps no session of it.
    expect(await settings.answers.getValue()).toEqual({
      "onlyfans.com": {
        signedIn: true,
        as: "the account of the test",
        detail: null,
        at: NOW,
      },
      "youtube.com": EARLIER,
    });
  });

  it("has a sending clear the answer of a site whose new session could not be checked", async () => {
    await settings.answers.setValue({ "onlyfans.com": EARLIER });
    fakeMediaToolkit({ token: TOKEN, sites: [onlyfans] });
    browserHas({
      leave: ["onlyfans.com"],
      cookies: [cookie("sess", "onlyfans.com")],
      tabs: [{ id: 7, url: "https://onlyfans.com/" }],
    });

    await send();

    expect(await settings.answers.getValue()).toEqual({});
  });
});

describe("What a sending missed of a site's page", () => {
  const unloaded = (url: string): Look[] => [{ url, status: "complete", values: null }];

  it("is kept by site, with the session it is about, until the site is sent with nothing missing", async () => {
    const NOW = Date.UTC(2026, 11, 4, 9, 30);
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    fakeMediaToolkit({
      token: TOKEN,
      sites: [{ ...onlyfans, checks: false }, patreon],
    });
    const has = {
      leave: ["onlyfans.com", "patreon.com"],
      cookies: [cookie("sess", "onlyfans.com"), cookie("session_id", ".patreon.com")],
    };
    browserHas({ ...has, own: unloaded });

    await overTime(() => send());

    const kept = {
      "onlyfans.com": {
        missing: ["bcTokenSha"],
        page: "failed",
        container: null,
        // The fake app's `saved` of the session it took, when it took it.
        saved: NOW / 1000,
      },
    };
    expect(await settings.missed.getValue()).toEqual(kept);

    // Another site sent, and this one not sent again: it stays.
    await send(["patreon.com"]);
    expect(await settings.missed.getValue()).toEqual(kept);

    // Sent again, with its page's value: it goes.
    browserHas(has);
    await send(["onlyfans.com"]);
    expect(await settings.missed.getValue()).toEqual({});
  });

  it("is listed by the app with the site, for the page to say, until the site is sent with nothing missing", async () => {
    fakeMediaToolkit({ token: TOKEN, sites: [{ ...onlyfans, checks: false }] });
    const has = {
      leave: ["onlyfans.com"],
      cookies: [cookie("sess", "onlyfans.com")],
    };
    browserHas({ ...has, own: unloaded });

    await overTime(() => send());
    const lacking = await sites();
    expect(lacking.kind === "done" && lacking.value[0]?.missing).toEqual([
      "bcTokenSha",
    ]);

    browserHas(has);
    await send();
    const whole = await sites();
    expect(whole.kind === "done" && whole.value[0]?.missing).toEqual([]);
  });

  it("is kept where the site was not sent again, and holds no value of the page", async () => {
    await settings.missed.setValue({
      "onlyfans.com": {
        missing: ["bcTokenSha"],
        page: "slow",
        container: null,
        saved: 1,
      },
    });
    fakeMediaToolkit({
      token: TOKEN,
      sites: [onlyfans],
      answers: {
        "PUT /api/extension/sessions/onlyfans.com": () =>
          Response.json({ detail: "The sites setting is fixed." }, { status: 400 }),
      },
    });
    browserHas({ leave: ["onlyfans.com"], cookies: [cookie("sess", "onlyfans.com")] });

    await send();

    expect(await settings.missed.getValue()).toMatchObject({
      "onlyfans.com": { page: "slow", saved: 1 },
    });
    const stored = JSON.stringify(await fakeBrowser.storage.local.get(null));
    expect(stored).not.toContain(PAGE_VALUE);
    expect(stored).not.toContain(COOKIE_VALUE);
  });
});

describe("A sending that takes a while", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is written down as begun before anything is sent, and taken away once it is through", async () => {
    fakeMediaToolkit({ token: TOKEN, sites: [onlyfans] });
    browserHas({ leave: ["onlyfans.com"], cookies: [cookie("sess", "onlyfans.com")] });
    const put = holdAnswers("PUT");

    const sending = send();
    await put.asked;
    expect(await settings.begun.getValue()).toEqual({
      at: expect.any(Number),
      sites: ["onlyfans.com"],
    });
    // Under way: not said as unfinished.
    expect(await unfinished()).toBeNull();
    expect(await settings.lastSent.getValue()).toBeNull();

    put.answer();
    await sending;
    expect(await settings.begun.getValue()).toBeNull();
    expect(await unfinished()).toBeNull();
    expect(await settings.lastSent.getValue()).toMatchObject({
      results: [{ site: "onlyfans.com", kind: "sent" }],
    });
  });

  describe("that was cut off", () => {
    const NOW = Date.UTC(2026, 11, 21, 9, 30);

    beforeEach(() => {
      vi.spyOn(Date, "now").mockReturnValue(NOW);
    });

    /**
     * What a new background script says of the sending under way, as Firefox
     * starts one after it stopped the last: nothing of the sending is left
     * in its memory.
     */
    async function saidAnew(): Promise<string | null> {
      vi.resetModules();
      const anew = await import("./send");
      const cut = await anew.unfinished();
      return cut && unfinishedWords(cut);
    }

    it("is said as not finished, with the sites the app took and those it did not", async () => {
      fakeMediaToolkit({
        token: TOKEN,
        sites: [{ ...onlyfans, checks: false }, patreon],
      });
      browserHas({
        leave: ["onlyfans.com", "patreon.com"],
        cookies: [cookie("sess", "onlyfans.com"), cookie("session_id", ".patreon.com")],
        tabs: [{ id: 7, url: "https://onlyfans.com/" }],
      });
      const put = holdAnswers("PUT", "/api/extension/sessions/patreon.com");

      const sending = send();
      await put.asked;
      // patreon.com's session is listed from before: the app did not take it
      // of this sending.
      expect(await saidAnew()).toBe(
        `The last sending did not finish: it began ${when(NOW / 1000)}, with onlyfans.com and patreon.com. The app took onlyfans.com, and not patreon.com.`,
      );
      expect(await settings.lastSent.getValue()).toBeNull();

      put.answer();
      await sending;
    });

    it("says that the app took each of its sites where it was cut off after the last", async () => {
      fakeMediaToolkit({
        token: TOKEN,
        sites: [onlyfans, patreon],
        checks: {
          "onlyfans.com": {
            signedIn: true,
            as: "the account of the test",
            detail: null,
          },
        },
      });
      browserHas({
        leave: ["onlyfans.com", "patreon.com"],
        cookies: [cookie("sess", "onlyfans.com"), cookie("session_id", ".patreon.com")],
        tabs: [{ id: 7, url: "https://onlyfans.com/" }],
      });
      const check = holdAnswers("POST");

      const sending = send(["patreon.com", "onlyfans.com"]);
      await check.asked;
      expect(await saidAnew()).toBe(
        `The last sending did not finish: it began ${when(NOW / 1000)}, with patreon.com and onlyfans.com, and the app took each of them.`,
      );

      check.answer();
      await sending;
    });

    it("says that the app took none of its sites where it was cut off before the first", async () => {
      fakeMediaToolkit({ token: TOKEN, sites: [onlyfans, patreon] });
      browserHas({
        leave: ["onlyfans.com"],
        cookies: [cookie("sess", "onlyfans.com")],
      });
      const put = holdAnswers("PUT");

      const sending = send();
      await put.asked;
      expect(await saidAnew()).toBe(
        `The last sending did not finish: it began ${when(NOW / 1000)}, with onlyfans.com and patreon.com, and the app took none of them.`,
      );

      put.answer();
      await sending;
    });

    it("says the sites alone where the app does not answer", async () => {
      await settings.begun.setValue({
        at: NOW,
        sites: ["onlyfans.com", "patreon.com"],
      });
      vi.stubGlobal("fetch", async () => {
        throw new TypeError("NetworkError when attempting to fetch resource.");
      });

      const cut = await unfinished();

      expect(cut).toEqual({
        at: NOW,
        sites: ["onlyfans.com", "patreon.com"],
        taken: null,
      });
      expect(cut && unfinishedWords(cut)).toBe(
        `The last sending did not finish: it began ${when(NOW / 1000)}, with onlyfans.com and patreon.com.`,
      );
    });

    it("counts a site as taken by when the app got its session, from when the sending began on", async () => {
      await settings.begun.setValue({
        at: NOW,
        sites: ["onlyfans.com", "patreon.com", "fansly.com", "example.com"],
      });
      fakeMediaToolkit({
        token: TOKEN,
        sites: [
          // In seconds, where `at` is in milliseconds.
          { ...onlyfans, saved: NOW / 1000 + 5 },
          { ...patreon, saved: NOW / 1000 - 5 },
          { ...youtube, site: "fansly.com", saved: null },
          // example.com was to be sent by its name, and the app lists it not.
        ],
      });

      expect(await unfinished()).toEqual({
        at: NOW,
        sites: ["onlyfans.com", "patreon.com", "fansly.com", "example.com"],
        taken: ["onlyfans.com"],
      });
    });
  });

  it("keeps the background script awake while it is under way, and no longer", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const stirred = vi
      .spyOn(promised.runtime, "getPlatformInfo")
      .mockResolvedValue({ os: "win", arch: "x86-64" } as Browser.runtime.PlatformInfo);
    fakeMediaToolkit({ token: TOKEN, sites: [onlyfans] });
    browserHas({ leave: ["onlyfans.com"], cookies: [cookie("sess", "onlyfans.com")] });
    const check = holdAnswers("POST");

    const sending = send();
    await check.asked;
    vi.advanceTimersByTime(AWAKE_EVERY * 3);
    expect(stirred).toHaveBeenCalledTimes(3);

    check.answer();
    await sending;
    vi.advanceTimersByTime(AWAKE_EVERY * 3);
    expect(stirred).toHaveBeenCalledTimes(3);
  });

  it("keeps the background script awake while it reads a site's page, however long that takes", async () => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
    });
    const stirred = vi
      .spyOn(promised.runtime, "getPlatformInfo")
      .mockResolvedValue({ os: "win", arch: "x86-64" } as Browser.runtime.PlatformInfo);
    const app = fakeMediaToolkit({
      token: TOKEN,
      sites: [{ ...onlyfans, checks: false }],
    });
    const { opened } = browserHas({
      leave: ["onlyfans.com"],
      cookies: [cookie("sess", "onlyfans.com")],
      own: (url) => [{ url, status: "loading", values: null }],
    });

    const sending = send();
    await vi.advanceTimersByTimeAsync(AWAKE_EVERY * 5);
    // Still reading the page: nothing is sent yet, and the script is awake.
    expect(opened.ownOpen()).toBe(true);
    expect(app.sessions().size).toBe(0);
    expect(stirred).toHaveBeenCalledTimes(5);

    await vi.advanceTimersByTimeAsync(PAGE_TIME);
    await sending;
    expect(app.sessions().size).toBe(1);
    expect(opened.ownOpen()).toBe(false);
  });

  it("keeps the background script awake for a check asked by a click, until the app has answered it", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const stirred = vi
      .spyOn(promised.runtime, "getPlatformInfo")
      .mockResolvedValue({ os: "win", arch: "x86-64" } as Browser.runtime.PlatformInfo);
    fakeMediaToolkit({
      token: TOKEN,
      // A site the app does not check: sending it asks no check of its own.
      sites: [patreon],
      checks: {
        "onlyfans.com": { signedIn: true, as: "the account of the test", detail: null },
      },
    });
    browserHas({ leave: ["patreon.com"], cookies: [cookie("sess", "patreon.com")] });
    const held = holdAnswers("POST");

    const checking = check("onlyfans.com");
    await held.asked;
    vi.advanceTimersByTime(AWAKE_EVERY * 3);
    expect(stirred).toHaveBeenCalledTimes(3);

    // A sending that comes and goes meanwhile leaves the check waited for.
    await send();
    vi.advanceTimersByTime(AWAKE_EVERY * 2);
    expect(stirred).toHaveBeenCalledTimes(5);

    held.answer();
    await checking;
    vi.advanceTimersByTime(AWAKE_EVERY * 3);
    expect(stirred).toHaveBeenCalledTimes(5);
  });
});

/**
 * Hold the stand-in app's answers to the requests of `method`, of `path`
 * where one is given, until `answer` is called; `asked` is there once the
 * first of them came.
 */
function holdAnswers(method: string, path?: string) {
  const app = globalThis.fetch;
  const asked: PromiseWithResolvers<void> = Promise.withResolvers();
  const held: PromiseWithResolvers<void> = Promise.withResolvers();
  vi.stubGlobal("fetch", async (input: URL | string, init: RequestInit = {}) => {
    const of = path === undefined || new URL(input).pathname === path;
    if ((init.method ?? "GET") === method && of) {
      asked.resolve();
      await held.promise;
    }
    return app(input, init);
  });
  return { asked: asked.promise, answer: () => held.resolve() };
}
