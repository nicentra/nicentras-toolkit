import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { cookieChanges, promised } from "../../test/browser";
import { alarms, pass, quiet, stopClock } from "../../test/clock";
import {
  type FakeOptions,
  fakeMediaToolkit,
  tokenRefused,
} from "../../test/fake-media-toolkit";
import {
  ADDRESS,
  browserHas,
  COOKIE_VALUE,
  cookie,
  PAGE_VALUE,
  TOKEN,
  WORK,
} from "../../test/signed-in";
import type { OpenTab } from "../../test/tabs";
import type { ListedSite } from "./app";
import { appAnswered, followSwitch, listen, MIRROR, START_ANEW } from "./auto-send";
import { listen as listenToPages } from "./messages";
import { send } from "./send";
import * as settings from "./settings";
import { ALARM, LIMIT, REST, RETRY } from "./to-send";
import { waitingWords } from "./words";

const SECOND = 1_000;
const HOUR = 60 * 60 * SECOND;

const patreon: ListedSite = {
  site: "patreon.com",
  wanted: true,
  saved: 1796378400,
  storage: [],
  missing: [],
  checks: true,
};
const onlyfans: ListedSite = {
  ...patreon,
  site: "onlyfans.com",
  storage: ["bcTokenSha"],
};
const youtube: ListedSite = { ...patreon, site: "youtube.com", wanted: false };
const SITES = [patreon, onlyfans, youtube];
const LEAVE = SITES.map(({ site }) => site);

/** The background script begins to run: none of its listeners is there yet. */
async function start(): Promise<void> {
  cookieChanges.removeAllListeners();
  fakeBrowser.alarms.onAlarm.removeAllListeners();
  fakeBrowser.runtime.onSuspend.removeAllListeners();
  listen();
  await quiet();
}

/** The switch was turned on a while ago, and the app has listed its sites since. */
async function turnedOn(): Promise<void> {
  await settings.sendOnChange.setValue(true);
  await settings.wantedSites.setValue(["patreon.com", "onlyfans.com"]);
  localStorage.setItem(MIRROR, "on");
  await start();
}

/** What the background script answers the popup or the options page that asks it. */
async function asked(ask: "status" | "followSwitch"): Promise<unknown> {
  fakeBrowser.runtime.onMessage.removeAllListeners();
  listenToPages();
  const [answer] = await fakeBrowser.runtime.onMessage.trigger(
    { tool: "media-toolkit", ask },
    { id: fakeBrowser.runtime.id, url: fakeBrowser.runtime.getURL("/options.html") },
    () => undefined,
  );
  return answer;
}

/** A stand-in app that can be away, and can answer otherwise, from now on. */
function app(options: Partial<FakeOptions> = {}) {
  const answers: NonNullable<FakeOptions["answers"]> = {};
  const fake = fakeMediaToolkit({ token: TOKEN, sites: SITES, answers, ...options });
  const of = (method: string) =>
    fake.arrived.filter((arrival) => arrival.method === method);
  return {
    ...fake,
    answers,
    /** The sites whose session arrived, in order. */
    sent: () => of("PUT").map(({ path }) => path.split("/").at(-1)),
    checks: () => of("POST"),
    /** How often it was asked whether it is there. */
    asked: () => fake.arrived.filter(({ path }) => path.endsWith("/hello")).length,
    goAway: () => {
      answers["GET /api/extension/hello"] = () => {
        throw new TypeError("NetworkError when attempting to fetch resource.");
      };
    },
    comeBack: () => {
      delete answers["GET /api/extension/hello"];
    },
  };
}

/** The browser is signed in to the sites, in the default store. */
function signedIn({ tabs = [] as OpenTab[] } = {}) {
  const cookies = [
    cookie("session_id", ".patreon.com"),
    cookie("sess", "onlyfans.com"),
  ];
  return { cookies, ...browserHas({ leave: LEAVE, cookies, tabs }) };
}

/** What a site's row says of its waiting; nothing where it does not wait. */
async function says(site: string): Promise<string | null> {
  const entry = (await settings.toSend.getValue())[site];
  return entry ? waitingWords(entry, ADDRESS) : null;
}

const changes = (changed: Browser.cookies.Cookie) =>
  cookieChanges.trigger({ cookie: changed });

const partitioned = (topLevelSite: string): Browser.cookies.Cookie => ({
  ...cookie("cf_clearance", ".patreon.com"),
  partitionKey: { topLevelSite },
});

beforeEach(async () => {
  localStorage.clear();
  stopClock(Date.UTC(2026, 11, 25, 9));
  await settings.address.setValue(ADDRESS);
  await settings.token.setValue(TOKEN);
});

it("sends a site a minute after its last change, checks nothing, and says that it went by itself", async () => {
  const media = app();
  const { cookies } = signedIn();
  await settings.answers.setValue({
    "patreon.com": { signedIn: true, as: "the account before", detail: null, at: 1 },
  });
  await turnedOn();

  changes(cookie("session_id", ".patreon.com"));
  await pass(40 * SECOND);
  cookies.push(cookie("device_id", "www.patreon.com"));
  changes(cookie("device_id", "www.patreon.com"));
  await pass(REST - SECOND);

  expect(media.arrived).toEqual([]);
  expect(await says("patreon.com")).toMatch(
    /^Its session changed .* is sent by itself/,
  );
  await pass(SECOND);

  expect(media.sent()).toEqual(["patreon.com"]);
  expect(media.sessions().get("patreon.com")).toMatchObject({
    cookies: [{ name: "session_id" }, { name: "device_id" }],
  });
  expect(media.checks()).toEqual([]);
  expect(await settings.toSend.getValue()).toEqual({});
  expect(await alarms()).toEqual({});
  expect(await settings.lastSent.getValue()).toMatchObject({
    byItself: true,
    results: [{ site: "patreon.com", kind: "sent", check: null }],
  });
  // The answer was about the session the app has no more.
  expect(await settings.answers.getValue()).toEqual({});
  expect(await settings.begun.getValue()).toBeNull();
});

describe("A change", () => {
  it.each<{ of: string; changed: Browser.cookies.Cookie; counts: string[] }>([
    {
      of: "a wanted site",
      changed: cookie("a", "patreon.com"),
      counts: ["patreon.com"],
    },
    {
      of: "a host below one",
      changed: cookie("a", ".www.patreon.com"),
      counts: ["patreon.com"],
    },
    {
      of: "a wanted site, in its own partition",
      changed: partitioned("https://patreon.com"),
      counts: ["patreon.com"],
    },
    {
      of: "a wanted site embedded in another",
      changed: partitioned("https://example.com"),
      counts: [],
    },
    {
      of: "a site whose name only ends alike",
      changed: cookie("a", "notpatreon.com"),
      counts: [],
    },
    {
      of: "a site the app does not want",
      changed: cookie("a", ".youtube.com"),
      counts: [],
    },
    {
      of: "a private window",
      changed: cookie("a", "patreon.com", "firefox-private"),
      counts: [],
    },
    {
      of: "a container the site is not read from",
      changed: cookie("a", "patreon.com", WORK),
      counts: [],
    },
  ])("of $of counts: $counts", async ({ changed, counts }) => {
    app();
    const cookies = [cookie("session_id", ".patreon.com"), changed];
    browserHas({
      leave: LEAVE,
      cookies,
      containers: [{ cookieStoreId: WORK, name: "Work" }],
    });
    await turnedOn();

    changes(changed);
    await quiet();

    expect(Object.keys(await settings.toSend.getValue())).toEqual(counts);
  });

  it("in a container counts where the site is read from it, also as its last cookie goes", async () => {
    app();
    const inWork = cookie("session_id", ".patreon.com", WORK);
    const cookies = [cookie("visitor", ".patreon.com"), inWork];
    browserHas({
      leave: LEAVE,
      cookies,
      containers: [{ cookieStoreId: WORK, name: "Work" }],
    });
    await settings.chosenStores.setValue({ "patreon.com": WORK });
    await turnedOn();

    // Not read from the default store any more.
    changes(cookie("visitor", ".patreon.com"));
    await quiet();
    expect(await settings.toSend.getValue()).toEqual({});

    cookies.splice(1, 1);
    cookieChanges.trigger({ cookie: inWork, removed: true });
    await quiet();
    expect(Object.keys(await settings.toSend.getValue())).toEqual(["patreon.com"]);
  });

  it("keeps nothing of the cookie", async () => {
    app();
    signedIn();
    await turnedOn();

    changes(cookie("session_id", ".patreon.com"));
    await quiet();

    const kept = JSON.stringify(await fakeBrowser.storage.local.get(null));
    expect(kept).toContain("patreon.com");
    expect(kept).not.toContain(COOKIE_VALUE);
    expect(kept).not.toContain("session_id");
  });
});

it("sends a site that never rests five minutes after its first change", async () => {
  const media = app();
  signedIn();
  await turnedOn();

  for (let passed = 0; passed < LIMIT; passed += 30 * SECOND) {
    expect(media.sent()).toEqual([]);
    changes(cookie("session_id", ".patreon.com"));
    await pass(30 * SECOND);
  }

  expect(media.sent()).toEqual(["patreon.com"]);
});

it("sends a site again that changed while it was being sent", async () => {
  const media = app();
  signedIn();
  media.answers["PUT /api/extension/sessions/patreon.com"] = () => {
    delete media.answers["PUT /api/extension/sessions/patreon.com"];
    changes(cookie("session_id", ".patreon.com"));
    return Response.json({ cookies: 1, saved: 1, missing: [] });
  };
  await turnedOn();

  changes(cookie("session_id", ".patreon.com"));
  await pass(REST);
  expect(media.sent()).toEqual(["patreon.com"]);
  expect(Object.keys(await settings.toSend.getValue())).toEqual(["patreon.com"]);

  await pass(REST);
  expect(media.sent()).toEqual(["patreon.com", "patreon.com"]);
  expect(await settings.toSend.getValue()).toEqual({});
});

describe("Where the app is not there", () => {
  it("tries again every 15 minutes, and sends what waited once it is", async () => {
    const media = app();
    signedIn();
    await turnedOn();
    media.goAway();

    changes(cookie("session_id", ".patreon.com"));
    await pass(REST);
    expect(media.asked()).toBe(1);
    expect(await says("patreon.com")).toContain(`Nothing answers at ${ADDRESS}.`);
    expect(await alarms()).toEqual({ [ALARM]: RETRY });

    await pass(2 * RETRY);
    expect(media.asked()).toBe(3);
    media.comeBack();
    await pass(RETRY);

    expect(media.sent()).toEqual(["patreon.com"]);
    expect(await alarms()).toEqual({});
    await pass(HOUR);
    expect(media.asked()).toBe(4);
  });

  it("sends what waited when a page finds the app, and no site that still rests", async () => {
    const media = app();
    signedIn({ tabs: [{ id: 7, url: "https://onlyfans.com/" }] });
    await turnedOn();
    media.goAway();
    changes(cookie("session_id", ".patreon.com"));
    await pass(REST);
    media.comeBack();
    changes(cookie("sess", "onlyfans.com"));

    await appAnswered();

    expect(media.sent()).toEqual(["patreon.com"]);
    expect(Object.keys(await settings.toSend.getValue())).toEqual(["onlyfans.com"]);
  });

  it("sends what waited once the popup or the options page, as it is opened, finds it", async () => {
    const media = app();
    signedIn();
    await turnedOn();
    media.goAway();
    changes(cookie("session_id", ".patreon.com"));
    await pass(REST);

    expect(await asked("status")).toMatchObject({ kind: "problem" });
    await quiet();
    expect(media.sent()).toEqual([]);

    media.comeBack();
    expect(await asked("status")).toMatchObject({ kind: "done" });
    await quiet();
    expect(media.sent()).toEqual(["patreon.com"]);
  });

  it("lets a site that has changed again meanwhile rest first", async () => {
    const media = app();
    signedIn();
    await turnedOn();
    media.goAway();
    changes(cookie("session_id", ".patreon.com"));
    await pass(REST);
    media.comeBack();
    changes(cookie("session_id", ".patreon.com"));

    await appAnswered();
    expect(media.sent()).toEqual([]);

    await pass(REST);
    expect(media.sent()).toEqual(["patreon.com"]);
  });
});

it.each([
  {
    says: "does not take the token",
    request: "GET /api/extension/hello",
    answer: tokenRefused,
    words: "The app did not take the token: That is not the token of this app.",
  },
  {
    says: "speaks another version of the contract",
    request: "GET /api/extension/hello",
    answer: () => Response.json({ app: "media-toolkit", protocol: 2 }),
    words: "The app speaks version 2 of the extension's contract",
  },
  {
    says: "refuses the session",
    request: "PUT /api/extension/sessions/patreon.com",
    answer: () => Response.json({ detail: "The site is paused." }, { status: 409 }),
    words: "Refused: The site is paused.",
  },
])(
  "does not ask again by itself an app that $says, until a page is opened or the site changes",
  async ({ request, answer, words }) => {
    const media = app();
    signedIn();
    await turnedOn();
    media.answers[request] = answer;

    changes(cookie("session_id", ".patreon.com"));
    await pass(REST);
    expect(await says("patreon.com")).toContain(words);
    expect(await alarms()).toEqual({});
    await pass(HOUR);
    expect(media.asked()).toBe(1);

    changes(cookie("session_id", ".patreon.com"));
    await pass(REST);
    expect(media.asked()).toBe(2);
    expect(await says("patreon.com")).toContain(words);

    delete media.answers[request];
    await appAnswered();
    expect(media.sent().at(-1)).toBe("patreon.com");
    expect(await settings.toSend.getValue()).toEqual({});
  },
);

describe("A value of the page that the app wants", () => {
  it("is read from an open tab of the site", async () => {
    const media = app();
    const { opened } = signedIn({ tabs: [{ id: 7, url: "https://onlyfans.com/" }] });
    await turnedOn();

    changes(cookie("sess", "onlyfans.com"));
    await pass(REST);

    expect(media.sessions().get("onlyfans.com")).toMatchObject({
      storage: { bcTokenSha: PAGE_VALUE },
    });
    expect(opened.create).not.toHaveBeenCalled();
  });

  it("keeps the site from being sent where no loaded tab gives it, and opens none", async () => {
    const media = app();
    const tabs = [{ id: 7, url: "https://onlyfans.com/", discarded: true }];
    const { opened } = signedIn({ tabs });
    await turnedOn();

    changes(cookie("sess", "onlyfans.com"));
    await pass(HOUR);

    expect(media.sent()).toEqual([]);
    expect(opened.create).not.toHaveBeenCalled();
    expect(await settings.lastSent.getValue()).toBeNull();
    expect(await says("onlyfans.com")).toContain(
      "No open tab of onlyfans.com to read bcTokenSha from, which the app wants with the session: open one.",
    );
    expect(await alarms()).toEqual({});

    // The next page opened does not try it: it would find no tab either.
    await appAnswered();
    expect(media.asked()).toBe(1);

    // The site's next change does, once a tab of it is loaded.
    tabs.splice(0, 1, { id: 7, url: "https://onlyfans.com/", discarded: false });
    signedIn({ tabs });
    changes(cookie("sess", "onlyfans.com"));
    await pass(REST);
    expect(media.sent()).toEqual(["onlyfans.com"]);
    expect(await settings.toSend.getValue()).toEqual({});
  });
});

describe("A click", () => {
  it("whose hidden tab has the site set cookies is followed by no sending, and sent them", async () => {
    vi.useFakeTimers({
      toFake: ["Date", "setTimeout", "clearTimeout"],
      now: Date.now(),
    });
    const media = app();
    const cookies = [cookie("sess", "onlyfans.com")];
    const signsInWith = (newer: Browser.cookies.Cookie) => {
      cookies.splice(0, 1, newer);
      changes(newer);
    };
    const { opened } = browserHas({
      leave: LEAVE,
      cookies,
      own: (url) => {
        signsInWith(cookie("sess_of_the_page", "onlyfans.com"));
        return [{ url, status: "complete", values: { bcTokenSha: PAGE_VALUE } }];
      },
    });
    // The page says goodbye as it is closed, and the answer comes after it.
    const close = opened.remove.getMockImplementation();
    opened.remove.mockImplementation(async (id) => {
      setTimeout(() => signsInWith(cookie("sess_of_the_goodbye", "onlyfans.com")), 300);
      await close?.(id);
    });
    await turnedOn();

    const sending = send(["onlyfans.com"]);
    for (let turn = 0; turn < 100; turn++) await vi.advanceTimersByTimeAsync(50);
    await sending;
    await pass(HOUR);

    expect(media.sent()).toEqual(["onlyfans.com"]);
    expect(media.sessions().get("onlyfans.com")).toMatchObject({
      cookies: [{ name: "sess_of_the_goodbye" }],
    });
    expect(await settings.toSend.getValue()).toEqual({});
  });

  it("whose hidden tab has the site set cookies puts nothing on the list where the app refuses it either", async () => {
    const media = app();
    media.answers["PUT /api/extension/sessions/onlyfans.com"] = () =>
      Response.json({ detail: "The site is paused." }, { status: 409 });
    browserHas({
      leave: LEAVE,
      cookies: [cookie("sess", "onlyfans.com")],
      own: (url) => {
        changes(cookie("sess", "onlyfans.com"));
        return [{ url, status: "complete", values: { bcTokenSha: PAGE_VALUE } }];
      },
    });
    await turnedOn();

    await send(["onlyfans.com"]);
    await quiet();

    expect(media.sent()).toEqual(["onlyfans.com"]);
    expect(await settings.toSend.getValue()).toEqual({});
  });

  it("sends a site that waited, which then waits no more", async () => {
    const media = app();
    signedIn();
    await turnedOn();
    changes(cookie("session_id", ".patreon.com"));
    await pass(10 * SECOND);

    await send(["patreon.com"]);
    await pass(HOUR);

    expect(media.sent()).toEqual(["patreon.com"]);
    expect(await settings.toSend.getValue()).toEqual({});
  });

  it("and a sending by itself do not send a site at once", async () => {
    const media = app();
    signedIn();
    let answer: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (answer = resolve));
    const { fetch } = globalThis;
    vi.stubGlobal("fetch", async (input: URL, init?: RequestInit) => {
      const answered = await fetch(input, init);
      if (init?.method === "PUT") await held;
      return answered;
    });
    await turnedOn();
    changes(cookie("session_id", ".patreon.com"));
    await pass(REST - SECOND);

    const clicked = send(["patreon.com"]);
    await pass(2 * SECOND);
    // The rest is over, and the click's session is on its way still.
    expect(media.sent()).toEqual(["patreon.com"]);
    answer();
    await clicked;
    await pass(HOUR);

    // The app has it: there is nothing left to send by itself.
    expect(media.sent()).toEqual(["patreon.com"]);
  });
});

// A visit without signing in leaves cookies too: only the owner can tell which
// container's session is the right one.
describe("A site with cookies in more than one container", () => {
  const inWork = cookie("the account's", ".patreon.com", WORK);
  const visit = cookie("a visit's", ".patreon.com");
  const HELD = "It would be read from no container now";

  /** The browser has these cookies of the site, and may be given others. */
  function browserWith(...cookies: Browser.cookies.Cookie[]) {
    browserHas({
      leave: LEAVE,
      cookies,
      containers: [{ cookieStoreId: WORK, name: "Work" }],
    });
    return cookies;
  }

  /** The cookies of the site's session that the app has. */
  const has = (media: ReturnType<typeof app>) =>
    (
      media.sessions().get("patreon.com") as { cookies: { name: string }[] }
    ).cookies.map(({ name }) => name);

  it("is not sent from another one than before, says so, and is once a click has sent it from there", async () => {
    const media = app();
    const cookies = browserWith(inWork);
    await turnedOn();
    await send(["patreon.com"]);

    cookies.push(visit);
    changes(visit);
    await pass(REST);
    expect(has(media)).toEqual(["the account's"]);
    expect(await says("patreon.com")).toContain(HELD);

    await send(["patreon.com"]);
    expect(await says("patreon.com")).toBeNull();
    media.arrived.length = 0;
    changes(visit);
    await pass(REST);
    expect(media.sent()).toEqual(["patreon.com"]);
  });

  it("goes on being sent from the one before, whatever changes in another", async () => {
    const media = app();
    const cookies = browserWith(visit);
    await turnedOn();
    await send(["patreon.com"]);
    media.arrived.length = 0;

    cookies.push(inWork);
    changes(inWork);
    await pass(REST);
    expect(media.sent()).toEqual([]);

    changes(visit);
    await pass(REST);
    expect(media.sent()).toEqual(["patreon.com"]);
    expect(has(media)).toEqual(["a visit's"]);
  });

  it("is sent from the one chosen in its row, wherever it was sent from before", async () => {
    const media = app();
    browserWith(inWork, visit);
    await turnedOn();
    await send(["patreon.com"]);
    expect(has(media)).toEqual(["a visit's"]);
    await settings.chosenStores.setValue({ "patreon.com": WORK });

    changes(inWork);
    await pass(REST);

    expect(has(media)).toEqual(["the account's"]);
  });

  it("says why it waits also as its session changes where it was sent from before", async () => {
    app();
    const cookies = browserWith(inWork);
    await turnedOn();
    await send(["patreon.com"]);

    // A visit from before the switch was turned on: no change was heard of it.
    cookies.push(visit);
    changes(inWork);
    await pass(REST);

    expect(await says("patreon.com")).toContain(HELD);
  });

  it.each<{ where: string; cookies: Browser.cookies.Cookie[]; chosen?: string }>([
    { where: "nothing is chosen", cookies: [inWork, visit] },
    { where: "the one chosen has none any more", cookies: [visit], chosen: WORK },
  ])(
    "waits where it was never sent since that is kept, and $where",
    async ({ cookies, chosen }) => {
      const media = app();
      browserWith(...cookies);
      if (chosen) await settings.chosenStores.setValue({ "patreon.com": chosen });
      await turnedOn();

      changes(visit);
      changes(inWork);
      await pass(REST);

      expect(media.sent()).toEqual([]);
      expect(await says("patreon.com")).toContain(HELD);
    },
  );
});

it("passes over a site that the app does not want any more", async () => {
  const media = app({ sites: [{ ...patreon, wanted: false }, onlyfans] });
  signedIn();
  await turnedOn();

  changes(cookie("session_id", ".patreon.com"));
  await pass(REST);

  expect(media.sent()).toEqual([]);
  expect(await settings.toSend.getValue()).toEqual({});
  expect(await settings.wantedSites.getValue()).toEqual(["onlyfans.com"]);
});

describe("The list", () => {
  it("outlasts the background script being stopped", async () => {
    const media = app();
    signedIn();
    await turnedOn();
    changes(cookie("session_id", ".patreon.com"));
    await pass(30 * SECOND);

    await start();
    await pass(30 * SECOND);

    expect(media.sent()).toEqual(["patreon.com"]);
  });

  it("gets its alarm again once Firefox has started, a minute after it", async () => {
    const media = app();
    signedIn();
    await turnedOn();
    media.goAway();
    changes(cookie("session_id", ".patreon.com"));
    await pass(REST);
    media.comeBack();

    // Firefox quits, and is started the next day: it kept no alarm.
    await fakeBrowser.alarms.clearAll();
    await fakeBrowser.storage.session.clear();
    vi.setSystemTime(Date.now() + 24 * HOUR);
    await start();

    expect(await alarms()).toEqual({ [ALARM]: REST });
    await pass(REST);
    expect(media.sent()).toEqual(["patreon.com"]);
  });
});

describe("The switch", () => {
  /** Firefox stops the background script, which is told, and starts it for what comes. */
  const stop = async () => {
    await fakeBrowser.runtime.onSuspend.trigger();
    cookieChanges.removeAllListeners();
  };

  it("is off at first: no cookie is listened for, and nothing is kept or set", async () => {
    app();
    signedIn();
    await start();

    expect(cookieChanges.hasListeners()).toBe(false);
    await appAnswered();
    await send();
    await stop();

    expect(await alarms()).toEqual({});
    expect(await settings.wantedSites.getValue()).toBeNull();
    expect(await settings.toSend.getValue()).toEqual({});
  });

  it("turned on, listens at once, and has the script started once more, to be woken from then on", async () => {
    const media = app();
    signedIn();
    await start();
    await settings.sendOnChange.setValue(true);
    await asked("followSwitch");

    changes(cookie("session_id", ".patreon.com"));
    await quiet();
    expect(Object.keys(await settings.toSend.getValue())).toEqual(["patreon.com"]);

    // Firefox goes by the listeners a run of the script was begun with.
    await stop();
    expect(await alarms()).toHaveProperty([START_ANEW]);
    listen();
    expect(cookieChanges.hasListeners()).toBe(true);
    await pass(REST);
    expect(media.sent()).toEqual(["patreon.com"]);

    // Once is enough.
    await stop();
    expect(await alarms()).toEqual({});
  });

  it("turned off, forgets what waited, and has the script started once more without the listener", async () => {
    const media = app();
    signedIn();
    await turnedOn();
    changes(cookie("session_id", ".patreon.com"));
    await quiet();

    await settings.sendOnChange.setValue(false);
    await followSwitch();

    expect(cookieChanges.hasListeners()).toBe(false);
    expect(await settings.toSend.getValue()).toEqual({});
    expect(await settings.wantedSites.getValue()).toBeNull();
    expect(await alarms()).toEqual({});
    await stop();
    expect(await alarms()).toHaveProperty([START_ANEW]);
    listen();
    expect(cookieChanges.hasListeners()).toBe(false);
    await pass(HOUR);
    expect(media.arrived).toEqual([]);
  });

  it("is followed where its mirror is gone, as after the extension's data was cleared", async () => {
    app();
    signedIn();
    await turnedOn();
    localStorage.clear();

    await start();

    expect(cookieChanges.hasListeners()).toBe(true);
    expect(localStorage.getItem(MIRROR)).not.toBeNull();
    await stop();
    expect(await alarms()).toHaveProperty([START_ANEW]);
  });
});

it("says why a site waits where the browser is no longer signed in to it, or not let into it", async () => {
  const media = app();
  signedIn();
  await turnedOn();
  vi.spyOn(promised.cookies, "getAll").mockResolvedValue([]);

  changes(cookie("session_id", ".patreon.com"));
  await pass(REST);
  expect(await says("patreon.com")).toContain(
    "Not signed in to patreon.com in this browser: nothing was sent.",
  );

  browserHas({ leave: [], cookies: [] });
  changes(cookie("session_id", ".patreon.com"));
  await pass(REST);
  expect(await says("patreon.com")).toContain("No leave to read patreon.com yet");
  expect(media.sent()).toEqual([]);
});
