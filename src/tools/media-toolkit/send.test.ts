import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { fakeMediaToolkit, tokenRefused } from "../../test/fake-media-toolkit";
import type { Checked, ListedSite } from "./app";
import { AWAKE_EVERY, check, type SiteResult, send, sites, unfinished } from "./send";
import * as settings from "./settings";
import { originsFor } from "./sites";
import { answerWords, checkWords, problemWords, resultWords } from "./words";

const ADDRESS = "http://127.0.0.1:8000";
const TOKEN = "the token of the test";
const COOKIE_VALUE = "the session cookie of the test";
const PAGE_VALUE = "the page value of the test";

const onlyfans: ListedSite = {
  site: "onlyfans.com",
  wanted: true,
  saved: null,
  storage: ["bcTokenSha"],
  checks: true,
};
const patreon: ListedSite = {
  site: "patreon.com",
  wanted: true,
  saved: 1796378400,
  storage: [],
  checks: false,
};
const youtube: ListedSite = {
  site: "youtube.com",
  wanted: false,
  saved: null,
  storage: [],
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
}: {
  leave: string[];
  containers?: { cookieStoreId: string; name: string }[];
  cookies?: Browser.cookies.Cookie[];
  tabs?: { id: number; url: string; cookieStoreId?: string }[];
}) {
  vi.spyOn(promised.contextualIdentities, "query").mockResolvedValue(containers);
  const granted = leave.flatMap(originsFor);
  vi.spyOn(promised.permissions, "contains").mockImplementation(
    async ({ origins = [] }) => origins.every((origin) => granted.includes(origin)),
  );
  const getAll = vi
    .spyOn(promised.cookies, "getAll")
    .mockImplementation(async ({ domain = "", storeId }) =>
      cookies.filter(
        (c) => c.storeId === storeId && c.domain.replace(/^\./, "").endsWith(domain),
      ),
    );
  vi.spyOn(promised.tabs, "query").mockImplementation(
    async ({ cookieStoreId }) =>
      tabs
        .map((tab) => ({ cookieStoreId: "firefox-default", ...tab }))
        .filter((tab) => tab.cookieStoreId === cookieStoreId) as (Browser.tabs.Tab & {
        cookieStoreId: string;
      })[],
  );
  // Each tab's page has a value of its own store.
  vi.spyOn(promised.scripting, "executeScript").mockImplementation(
    async ({ target }) => {
      const store = tabs.find((tab) => tab.id === target.tabId)?.cookieStoreId;
      const value = store ? `${PAGE_VALUE} in ${store}` : PAGE_VALUE;
      return [{ documentId: "the page", frameId: 0, result: { bcTokenSha: value } }];
    },
  );
  return { getAll };
}

function said(results: SiteResult[]): Record<string, string[]> {
  return Object.fromEntries(results.map((r) => [r.site, resultWords(r, ADDRESS)]));
}

beforeEach(async () => {
  await settings.address.setValue(ADDRESS);
  await settings.token.setValue(TOKEN);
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

  it("says which site to open where the app misses a value of its page", async () => {
    fakeMediaToolkit({ token: TOKEN, sites: [{ ...onlyfans, checks: false }] });
    browserHas({
      leave: ["onlyfans.com"],
      cookies: [cookie("sess", "onlyfans.com")],
      tabs: [],
    });

    const report = await send();

    expect(report.kind === "done" && said(report.value)).toEqual({
      "onlyfans.com": [
        "Sent 1 cookie.",
        "Open onlyfans.com in a tab and send again: the app also wants bcTokenSha from its page.",
      ],
    });
  });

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

  it("says in which container to open the site where no tab of it is open there", async () => {
    fakeMediaToolkit({ token: TOKEN, sites: [{ ...onlyfans, checks: false }] });
    browserHas({
      leave: ["onlyfans.com"],
      containers: [{ cookieStoreId: WORK, name: "Work" }],
      cookies: [cookie("sess", "onlyfans.com", WORK)],
      tabs: [{ id: 7, url: "https://onlyfans.com/" }],
    });

    const report = await send();

    expect(report.kind === "done" && said(report.value)).toEqual({
      "onlyfans.com": [
        `Sent 1 cookie, read from the container "Work".`,
        `Open onlyfans.com in a tab of the container "Work" and send again: the app also wants bcTokenSha from its page.`,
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

  it("says why the app did not check, and keeps the answer there was", async () => {
    await settings.answers.setValue({ "onlyfans.com": EARLIER });
    fakeMediaToolkit({ token: TOKEN });

    const report = await check("onlyfans.com");

    expect(report.kind === "done" && checkWords(report.value, ADDRESS)).toBe(
      "Not checked: The app cannot check this site.",
    );
    expect(await settings.answers.getValue()).toEqual({ "onlyfans.com": EARLIER });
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
    });
    fakeMediaToolkit({
      token: TOKEN,
      sites: [onlyfans, patreon, { ...youtube, wanted: true, checks: true }],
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

  it("is said as not finished once the background script that sent it is gone", async () => {
    fakeMediaToolkit({ token: TOKEN, sites: [onlyfans, patreon] });
    browserHas({ leave: ["onlyfans.com"], cookies: [cookie("sess", "onlyfans.com")] });
    const check = holdAnswers("POST");

    const sending = send();
    await check.asked;
    // A new background script, as Firefox starts one after it stopped the
    // last: nothing of the sending is left in its memory.
    vi.resetModules();
    const anew = await import("./send");
    expect(await anew.unfinished()).toEqual({
      at: expect.any(Number),
      sites: ["onlyfans.com", "patreon.com"],
    });
    expect(await settings.lastSent.getValue()).toBeNull();

    check.answer();
    await sending;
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
 * Hold the stand-in app's answers to the requests of `method` until
 * `answer` is called; `asked` is there once the first of them came.
 */
function holdAnswers(method: string) {
  const app = globalThis.fetch;
  const asked = Promise.withResolvers<void>();
  const held = Promise.withResolvers<void>();
  vi.stubGlobal("fetch", async (input: URL | string, init: RequestInit = {}) => {
    if ((init.method ?? "GET") === method) {
      asked.resolve();
      await held.promise;
    }
    return app(input, init);
  });
  return { asked: asked.promise, answer: () => held.resolve() };
}
