import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { fakeMediaToolkit } from "../../test/fake-media-toolkit";
import type { ListedSite } from "./app";
import { AWAKE_EVERY, type SiteResult, send, sites, unfinished } from "./send";
import * as settings from "./settings";
import { originsFor } from "./sites";
import { problemWords, resultWords } from "./words";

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

function cookie(name: string, domain: string): Browser.cookies.Cookie {
  return {
    name,
    value: COOKIE_VALUE,
    domain,
    storeId: "firefox-default",
    session: false,
    hostOnly: !domain.startsWith("."),
    expirationDate: 1797242400,
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "lax",
  };
}

/** The browser: the sites the extension may read, their cookies and their open tabs. */
function browserHas({
  leave,
  cookies = [],
  tabs = [],
}: {
  leave: string[];
  cookies?: Browser.cookies.Cookie[];
  tabs?: { id: number; url: string }[];
}) {
  const granted = leave.flatMap(originsFor);
  vi.spyOn(promised.permissions, "contains").mockImplementation(
    async ({ origins = [] }) => origins.every((origin) => granted.includes(origin)),
  );
  const getAll = vi
    .spyOn(promised.cookies, "getAll")
    .mockImplementation(async ({ domain = "" }) =>
      cookies.filter((c) => c.domain.replace(/^\./, "").endsWith(domain)),
    );
  vi.spyOn(promised.tabs, "query").mockResolvedValue(tabs as Browser.tabs.Tab[]);
  vi.spyOn(promised.scripting, "executeScript").mockResolvedValue([
    { documentId: "the page", frameId: 0, result: { bcTokenSha: PAGE_VALUE } },
  ]);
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

it("lists the app's sites with whether the extension may read each", async () => {
  fakeMediaToolkit({ token: TOKEN, sites: [onlyfans, youtube] });
  browserHas({ leave: ["youtube.com"] });

  const report = await sites();

  expect(
    report.kind === "done" && report.value.map(({ site, leave }) => ({ site, leave })),
  ).toEqual([
    { site: "onlyfans.com", leave: false },
    { site: "youtube.com", leave: true },
  ]);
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
