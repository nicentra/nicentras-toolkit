import { describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { promised } from "../../test/browser";
import { readSession, sentCookie, sessionCookies, storesOf } from "./session";
import type { PassedOver } from "./stores";

type Cookie = Browser.cookies.Cookie;
/** A tab as Firefox gives it, with its cookie store, which the types (Chrome's) lack. */
type Tab = Browser.tabs.Tab & { cookieStoreId?: string };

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
      pageRead: false,
      store: { id: "firefox-default", container: null },
    });
  });

  it("reads the values the app names from an open tab of the site, its own host first", async () => {
    vi.spyOn(promised.cookies, "getAll").mockResolvedValue([
      cookie({ name: "sess", domain: "onlyfans.com" }),
    ]);
    vi.spyOn(promised.tabs, "query").mockResolvedValue([
      { id: 1, url: "https://example.com/", cookieStoreId: "firefox-default" },
      { id: 2, url: "https://www.onlyfans.com/", cookieStoreId: "firefox-default" },
      {
        id: 3,
        url: "https://onlyfans.com/my/settings",
        cookieStoreId: "firefox-default",
      },
    ] as Tab[]);
    const executeScript = vi
      .spyOn(promised.scripting, "executeScript")
      .mockImplementation(async ({ target }) =>
        target.tabId === 3
          ? [
              {
                documentId: "the page",
                frameId: 0,
                result: { bcTokenSha: "the page's value" },
              },
            ]
          : [],
      );

    const session = await readSession("onlyfans.com", ["bcTokenSha", "another"]);

    expect(executeScript.mock.calls.map(([call]) => call.target.tabId)).toEqual([3, 2]);
    expect(session.storage).toEqual({ bcTokenSha: "the page's value" });
    expect(session.pageRead).toBe(true);
  });

  it("goes on without the page's values where no tab of the site is open", async () => {
    vi.spyOn(promised.cookies, "getAll").mockResolvedValue([
      cookie({ name: "sess", domain: "onlyfans.com" }),
    ]);
    vi.spyOn(promised.tabs, "query").mockResolvedValue([]);

    const session = await readSession("onlyfans.com", ["bcTokenSha"]);

    expect(session).toMatchObject({ storage: {}, pageRead: false });
    expect(session.cookies).toHaveLength(1);
  });

  it("does not read the page of a site it has no cookies of", async () => {
    vi.spyOn(promised.cookies, "getAll").mockResolvedValue([]);
    const query = vi.spyOn(promised.tabs, "query");

    const session = await readSession("onlyfans.com", ["bcTokenSha"]);

    expect(session.cookies).toEqual([]);
    expect(query).not.toHaveBeenCalled();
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
    const query = vi.spyOn(promised.tabs, "query").mockResolvedValue([
      { id: 1, url: "https://onlyfans.com/", cookieStoreId: "firefox-default" },
      { id: 2, url: "https://onlyfans.com/", cookieStoreId: PERSONAL },
      { id: 3, url: "https://onlyfans.com/", cookieStoreId: WORK },
    ] as Tab[]);
    const executeScript = vi
      .spyOn(promised.scripting, "executeScript")
      .mockImplementation(async ({ target }) => [
        {
          documentId: "the page",
          frameId: 0,
          result: { bcTokenSha: `tab ${target.tabId}` },
        },
      ]);

    const session = await readSession("onlyfans.com", ["bcTokenSha"], WORK);

    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({ cookieStoreId: WORK }),
    );
    expect(executeScript.mock.calls.map(([call]) => call.target.tabId)).toEqual([3]);
    expect(session).toMatchObject({
      storage: { bcTokenSha: "tab 3" },
      pageRead: true,
      store: { id: WORK, container: "Work" },
    });
  });

  it("goes on without the page's values where only another store's tab of the site is open", async () => {
    storesHave([WORK]);
    vi.spyOn(promised.tabs, "query").mockResolvedValue([
      { id: 1, url: "https://onlyfans.com/", cookieStoreId: "firefox-default" },
    ] as Tab[]);
    const executeScript = vi.spyOn(promised.scripting, "executeScript");

    const session = await readSession("onlyfans.com", ["bcTokenSha"]);

    expect(executeScript).not.toHaveBeenCalled();
    expect(session).toMatchObject({ storage: {}, pageRead: false });
    expect(session.cookies).toHaveLength(1);
  });
});
