import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { promised } from "../../test/browser";
import { browserTabs, type Look, OWN_TAB, overTime } from "../../test/tabs";
import {
  PAGE_TIME,
  readSession,
  SETTLE_TIME,
  sentCookie,
  sessionCookies,
  storesOf,
} from "./session";
import type { PassedOver } from "./stores";

type Cookie = Browser.cookies.Cookie;

function cookie(fields: Partial<Cookie> & { name: string; domain: string }): Cookie {
  return {
    value: "the value of the test",
    storeId: "firefox-default",
    session: false,
    hostOnly: !fields.domain.startsWith("."),
    expirationDate: 1797242400,
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    ...fields,
  };
}

function names(cookies: Cookie[]): string[] {
  return cookies.map((c) => c.name);
}

describe("which cookies are a site's session", () => {
  it("are the site's and those of the hosts below it, and no other host's", () => {
    const cookies = [
      cookie({ name: "own", domain: "onlyfans.com" }),
      cookie({ name: "domain-wide", domain: ".onlyfans.com" }),
      cookie({ name: "below", domain: "www.onlyfans.com" }),
      cookie({ name: "other", domain: "notonlyfans.com" }),
      cookie({ name: "above", domain: ".com" }),
    ];

    expect(names(sessionCookies(cookies, "onlyfans.com"))).toEqual([
      "own",
      "domain-wide",
      "below",
    ]);
  });

  it("take a partitioned cookie only where its partition is its own site", () => {
    const cookies = [
      cookie({ name: "unpartitioned", domain: "onlyfans.com" }),
      cookie({
        name: "__cf_bm",
        domain: ".onlyfans.com",
        partitionKey: { topLevelSite: "https://onlyfans.com" },
      }),
      cookie({
        name: "below-in-its-site",
        domain: "cdn.onlyfans.com",
        partitionKey: { topLevelSite: "https://onlyfans.com" },
      }),
      cookie({
        name: "embedded-elsewhere",
        domain: "onlyfans.com",
        partitionKey: { topLevelSite: "https://example.com" },
      }),
      cookie({
        name: "with-a-cross-site-ancestor",
        domain: "onlyfans.com",
        partitionKey: {
          topLevelSite: "https://onlyfans.com",
          hasCrossSiteAncestor: true,
        },
      }),
      cookie({ name: "empty-key", domain: "onlyfans.com", partitionKey: {} }),
    ];

    expect(names(sessionCookies(cookies, "onlyfans.com"))).toEqual([
      "unpartitioned",
      "__cf_bm",
      "below-in-its-site",
      "empty-key",
    ]);
  });
});

describe("a cookie is sent as the contract has it", () => {
  it("with its end in whole seconds", () => {
    const sent = sentCookie(
      cookie({ name: "sess", domain: ".onlyfans.com", expirationDate: 1797242400.734 }),
    );

    expect(sent).toEqual({
      name: "sess",
      value: "the value of the test",
      domain: ".onlyfans.com",
      hostOnly: false,
      path: "/",
      secure: true,
      httpOnly: true,
      expires: 1797242400,
    });
  });

  it("without an end where it lasts as long as the browser's session", () => {
    const sent = sentCookie(
      cookie({
        name: "sess",
        domain: "onlyfans.com",
        session: true,
        expirationDate: undefined,
      }),
    );

    expect(sent.expires).toBeNull();
  });
});

describe("reading a site's session", () => {
  it("asks for the cookies of every partition, whatever first-party isolation hides", async () => {
    const getAll = vi
      .spyOn(promised.cookies, "getAll")
      .mockResolvedValue([cookie({ name: "sess", domain: "onlyfans.com" })]);
    const tabs = browserTabs({});

    const session = await readSession("onlyfans.com", []);

    expect(getAll).toHaveBeenCalledWith({
      domain: "onlyfans.com",
      storeId: "firefox-default",
      firstPartyDomain: null,
      partitionKey: {},
    });
    expect(session).toEqual({
      cookies: [expect.objectContaining({ name: "sess" })],
      storage: {},
      alone: true,
      page: "unasked",
      store: { id: "firefox-default", container: null },
      readAt: expect.any(Number),
    });
    // The app wants nothing of the page: no tab is opened for it.
    expect(tabs.create).not.toHaveBeenCalled();
  });

  it("does not read the page of a site it has no cookies of", async () => {
    vi.spyOn(promised.cookies, "getAll").mockResolvedValue([]);
    const query = vi.spyOn(promised.tabs, "query");
    const create = vi.spyOn(promised.tabs, "create");

    const session = await readSession("onlyfans.com", ["bcTokenSha"]);

    expect(session.cookies).toEqual([]);
    expect(query).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
});

describe("reading the values of a site's page", () => {
  beforeEach(() => {
    vi.spyOn(promised.cookies, "getAll").mockResolvedValue([
      cookie({ name: "sess", domain: "onlyfans.com" }),
    ]);
  });

  it("reads them from the open tabs that are loaded, its own host first, and opens no tab where they give every one", async () => {
    const tabs = browserTabs({
      open: [
        {
          id: 1,
          url: "https://example.com/",
          values: { bcTokenSha: "another site's" },
        },
        {
          id: 2,
          url: "https://www.onlyfans.com/",
          values: { another: "the page's other" },
        },
        {
          id: 3,
          url: "https://onlyfans.com/my/settings",
          values: { bcTokenSha: "the page's value" },
        },
      ],
    });

    const session = await readSession("onlyfans.com", ["bcTokenSha", "another"]);

    expect(tabs.scripted()).toEqual([3, 2]);
    expect(session.storage).toEqual({
      bcTokenSha: "the page's value",
      another: "the page's other",
    });
    expect(session.page).toBe("read");
    expect(tabs.create).not.toHaveBeenCalled();
  });

  it("passes over an unloaded tab without waking it, and reads its own tab at that tab's address, closing it again", async () => {
    const tabs = browserTabs({
      open: [
        { id: 4, url: "http://onlyfans.com:8080/my/notifications", discarded: true },
      ],
      own: (url): Look[] => [
        { url: undefined, status: "loading", values: null },
        { url, status: "loading", values: {} },
        { url, status: "complete", values: { bcTokenSha: "the page's value" } },
      ],
    });

    const { value: session } = await overTime(() =>
      readSession("onlyfans.com", ["bcTokenSha"]),
    );

    // No script was tried in the owner's tab, and nothing else was done to it.
    expect(tabs.scripted()).not.toContain(4);
    expect(tabs.create).toHaveBeenCalledExactlyOnceWith({
      url: "about:blank",
      active: false,
      cookieStoreId: "firefox-default",
    });
    // Out of the tab strip before it goes to the site.
    expect(tabs.sent).toEqual([{ url: "http://onlyfans.com:8080/", hidden: true }]);
    expect(tabs.remove).toHaveBeenCalledExactlyOnceWith(OWN_TAB);
    expect(session).toMatchObject({
      storage: { bcTokenSha: "the page's value" },
      page: "read",
    });
  });

  it("opens the site's front page where no tab of it is open, and takes a value as soon as the page has it", async () => {
    const tabs = browserTabs({
      own: (url): Look[] => [
        { url, status: "loading", values: { bcTokenSha: "kept from a visit before" } },
      ],
    });

    const session = await readSession("onlyfans.com", ["bcTokenSha"]);

    expect(tabs.sent).toEqual([{ url: "https://onlyfans.com/", hidden: true }]);
    expect(session).toMatchObject({
      storage: { bcTokenSha: "kept from a visit before" },
      page: "read",
    });
    expect(tabs.ownOpen()).toBe(false);
  });

  it("reads its own tab again until the page's script has set a value once it has loaded", async () => {
    const tabs = browserTabs({
      own: (url): Look[] => [
        { url, status: "complete", values: {} },
        { url, status: "complete", values: {} },
        { url, status: "complete", values: { bcTokenSha: "set by the page's script" } },
      ],
    });

    const { value: session } = await overTime(() =>
      readSession("onlyfans.com", ["bcTokenSha"]),
    );

    expect(session).toMatchObject({
      storage: { bcTokenSha: "set by the page's script" },
      page: "read",
    });
    expect(tabs.ownOpen()).toBe(false);
  });

  it.each<{
    case: string;
    looks: (url: string) => Look[];
    page: string;
    soon: boolean;
  }>([
    {
      case: "has loaded and has no such value",
      looks: (url): Look[] => [{ url, status: "complete", values: {} }],
      page: "read",
      soon: true,
    },
    {
      case: "ends on an error page, where no script runs",
      looks: (url): Look[] => [
        { url, status: "loading", values: null },
        { url, status: "complete", values: null },
      ],
      page: "failed",
      soon: true,
    },
    {
      case: "ends on another site",
      looks: (url): Look[] => [
        { url, status: "loading", values: null },
        {
          url: undefined,
          status: "complete",
          values: { bcTokenSha: "another site's" },
        },
      ],
      page: "elsewhere",
      soon: true,
    },
    {
      case: "does not load in time",
      looks: (url): Look[] => [{ url, status: "loading", values: null }],
      page: "slow",
      soon: false,
    },
    {
      case: "has a script that never comes back",
      looks: (url): Look[] => [{ url, status: "complete", values: "hangs" }],
      page: "slow",
      soon: false,
    },
  ])(
    "closes its own tab and says so where the page $case",
    async ({ looks, page, soon }) => {
      const tabs = browserTabs({ own: looks });

      const { value: session, took } = await overTime(() =>
        readSession("onlyfans.com", ["bcTokenSha"]),
      );

      expect(session).toMatchObject({ storage: {}, page });
      expect(session.cookies).toHaveLength(1);
      expect(tabs.remove).toHaveBeenCalledExactlyOnceWith(OWN_TAB);
      expect(tabs.ownOpen()).toBe(false);
      // A page that is through is given up once it is, not when the time is up.
      if (soon) expect(took).toBeLessThan(SETTLE_TIME * 2);
      else expect(took).toBeGreaterThanOrEqual(PAGE_TIME - 100);
      expect(took).toBeLessThanOrEqual(PAGE_TIME + 500);
    },
  );

  it("says the page was read where an open tab was read, though its own tab could not be", async () => {
    browserTabs({
      open: [{ id: 2, url: "https://www.onlyfans.com/" }],
      own: (url): Look[] => [{ url, status: "complete", values: null }],
    });

    const { value: session } = await overTime(() =>
      readSession("onlyfans.com", ["bcTokenSha"]),
    );

    expect(session).toMatchObject({ storage: {}, page: "read" });
  });

  it("goes on without the value where its tab could not be opened, or was closed by the owner", async () => {
    vi.spyOn(promised.tabs, "query").mockResolvedValue([]);
    vi.spyOn(promised.tabs, "create").mockRejectedValue(
      new Error("No window to open it in"),
    );
    expect(await readSession("onlyfans.com", ["bcTokenSha"])).toMatchObject({
      storage: {},
      page: "failed",
    });

    const tabs = browserTabs({
      own: (url): Look[] => [{ url, status: "loading", values: null }],
      closedAfter: 2,
    });
    const { value: session } = await overTime(() =>
      readSession("onlyfans.com", ["bcTokenSha"]),
    );
    expect(session).toMatchObject({ storage: {}, page: "failed" });
    expect(session.cookies).toHaveLength(1);
    expect(tabs.ownOpen()).toBe(false);
  });

  it("reads its own tab on where the owner shows it meanwhile, and leaves it open for them", async () => {
    const tabs = browserTabs({
      own: (url): Look[] => [
        { url, status: "loading", values: null },
        { url, status: "loading", values: null },
        { url, status: "complete", values: { bcTokenSha: "the page's value" } },
      ],
      shownAfter: 1,
    });

    const { value: session } = await overTime(() =>
      readSession("onlyfans.com", ["bcTokenSha"]),
    );

    expect(session).toMatchObject({
      storage: { bcTokenSha: "the page's value" },
      page: "read",
    });
    expect(tabs.remove).not.toHaveBeenCalled();
  });

  it("keeps no value of a page that moved on to another site before its script ran", async () => {
    browserTabs({
      open: [
        // Its address was the site's when the tabs were asked for.
        { id: 5, url: "https://onlyfans.com/", values: { bcTokenSha: "the page's" } },
      ],
    });
    vi.spyOn(promised.scripting, "executeScript").mockResolvedValue([
      {
        documentId: "the page",
        frameId: 0,
        result: {
          host: "another-site.example",
          values: { bcTokenSha: "another site's" },
        },
      },
    ]);

    const { value: session } = await overTime(() =>
      readSession("onlyfans.com", ["bcTokenSha"]),
    );

    expect(session.storage).toEqual({});
  });
});

describe("which cookie store a site is read from", () => {
  const PERSONAL = "firefox-container-1";
  const WORK = "firefox-container-2";
  const GONE = "firefox-container-9";
  const PRIVATE = "firefox-private";

  /** A browser with two containers, and a cookie of the site, named after its store, in each store named. */
  function storesHave(stores: string[], containers = true) {
    const query = vi.spyOn(promised.contextualIdentities, "query");
    if (containers)
      query.mockResolvedValue([
        { cookieStoreId: PERSONAL, name: "Personal" },
        { cookieStoreId: WORK, name: "Work" },
      ]);
    // As Firefox says it where containers are switched off.
    else
      query.mockRejectedValue(
        new Error("Contextual identities are currently disabled"),
      );
    return vi
      .spyOn(promised.cookies, "getAll")
      .mockImplementation(async ({ storeId = "" }) =>
        stores.includes(storeId)
          ? [cookie({ name: storeId, domain: "onlyfans.com", storeId })]
          : [],
      );
  }

  it.each<{
    case: string;
    stores: string[];
    chosen?: string;
    containers?: boolean;
    read: string | null;
    passedOver?: PassedOver;
  }>([
    {
      case: "the default store alone",
      stores: ["firefox-default"],
      read: "firefox-default",
    },
    { case: "one container alone", stores: [WORK], read: WORK },
    {
      case: "the default store before a container, where nothing was chosen",
      stores: ["firefox-default", WORK],
      read: "firefox-default",
    },
    {
      case: "the first container in Firefox's order, where the default store has none",
      stores: [WORK, PERSONAL],
      read: PERSONAL,
    },
    {
      case: "the container chosen, over the default store",
      stores: ["firefox-default", WORK],
      chosen: WORK,
      read: WORK,
    },
    {
      case: "the default store chosen, over a container",
      stores: [PERSONAL, "firefox-default"],
      chosen: "firefox-default",
      read: "firefox-default",
    },
    {
      case: "as if nothing was chosen, where the container chosen is gone",
      stores: ["firefox-default", WORK],
      chosen: GONE,
      read: "firefox-default",
      passedOver: { id: GONE, container: null, why: "gone" },
    },
    {
      case: "as if nothing was chosen, where the container chosen has no cookie of the site any more",
      stores: [WORK],
      chosen: PERSONAL,
      read: WORK,
      passedOver: { id: PERSONAL, container: "Personal", why: "empty" },
    },
    {
      case: "none, where no store has its cookies",
      stores: [],
      read: null,
    },
    {
      case: "never a private window's",
      stores: [PRIVATE],
      chosen: PRIVATE,
      read: null,
      passedOver: { id: PRIVATE, container: null, why: "gone" },
    },
    {
      case: "the default store alone, and nothing said of a choice, where containers are switched off",
      stores: ["firefox-default", WORK],
      chosen: WORK,
      containers: false,
      read: "firefox-default",
    },
  ])("is $case", async ({ stores, chosen, containers, read, passedOver = null }) => {
    const getAll = storesHave(stores, containers);

    const standing = await storesOf("onlyfans.com", chosen);
    const session = await readSession("onlyfans.com", [], chosen);

    expect(standing.read?.id ?? null).toBe(read);
    expect(standing.passedOver).toEqual(passedOver);
    expect(session.store?.id ?? null).toBe(read);
    // The cookies sent are those of the store read, and of no other.
    expect(session.cookies.map((sent) => sent.name)).toEqual(read ? [read] : []);
    const asked = getAll.mock.calls.map(([details]) => details.storeId);
    expect(asked).not.toContain(PRIVATE);
    if (containers === false)
      expect(new Set(asked)).toEqual(new Set(["firefox-default"]));
  });

  it("says each store that has the site's cookies, the default one first and the containers in Firefox's order", async () => {
    storesHave([WORK, "firefox-default", PERSONAL]);

    expect((await storesOf("onlyfans.com")).having).toEqual([
      { id: "firefox-default", container: null },
      { id: PERSONAL, container: "Personal" },
      { id: WORK, container: "Work" },
    ]);
  });

  it("reads the page's values from a tab of the store it read, never from another container's", async () => {
    storesHave(["firefox-default", WORK]);
    const query = vi.spyOn(promised.tabs, "query");
    const tabs = browserTabs({
      open: [
        { id: 1, url: "https://onlyfans.com/", values: { bcTokenSha: "tab 1" } },
        {
          id: 2,
          url: "https://onlyfans.com/",
          cookieStoreId: PERSONAL,
          values: { bcTokenSha: "tab 2" },
        },
        {
          id: 3,
          url: "https://onlyfans.com/",
          cookieStoreId: WORK,
          values: { bcTokenSha: "tab 3" },
        },
      ],
    });

    const session = await readSession("onlyfans.com", ["bcTokenSha"], WORK);

    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({ cookieStoreId: WORK }),
    );
    expect(tabs.scripted()).toEqual([3]);
    expect(session).toMatchObject({
      storage: { bcTokenSha: "tab 3" },
      page: "read",
      store: { id: WORK, container: "Work" },
    });
  });

  it("opens its own tab in the container it read, where only another store's tab of the site is open", async () => {
    storesHave([WORK]);
    const tabs = browserTabs({
      open: [
        { id: 1, url: "http://onlyfans.com:8080/", values: { bcTokenSha: "tab 1" } },
      ],
      own: (url): Look[] => [
        { url, status: "complete", values: { bcTokenSha: "its own" } },
      ],
    });

    const session = await readSession("onlyfans.com", ["bcTokenSha"]);

    expect(tabs.scripted()).toEqual([OWN_TAB]);
    // Another store's tab says nothing of where the site is.
    expect(tabs.create).toHaveBeenCalledExactlyOnceWith({
      url: "about:blank",
      active: false,
      cookieStoreId: WORK,
    });
    expect(tabs.sent).toEqual([{ url: "https://onlyfans.com/", hidden: true }]);
    expect(tabs.remove).toHaveBeenCalledExactlyOnceWith(OWN_TAB);
    expect(session).toMatchObject({ storage: { bcTokenSha: "its own" }, page: "read" });
    expect(session.cookies).toHaveLength(1);
  });
});
