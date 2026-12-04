import { describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { promised } from "../../test/browser";
import { readSession, sentCookie, sessionCookies } from "./session";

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
    });
  });

  it("reads the values the app names from an open tab of the site, its own host first", async () => {
    vi.spyOn(promised.cookies, "getAll").mockResolvedValue([
      cookie({ name: "sess", domain: "onlyfans.com" }),
    ]);
    vi.spyOn(promised.tabs, "query").mockResolvedValue([
      { id: 1, url: "https://example.com/" },
      { id: 2, url: "https://www.onlyfans.com/" },
      { id: 3, url: "https://onlyfans.com/my/settings" },
    ] as Browser.tabs.Tab[]);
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
