import { describe, expect, it, vi } from "vitest";
import { fakeMediaToolkit, tokenRefused } from "../../test/fake-media-toolkit";
import { type Checked, checkSession, hello, listSites } from "./app";
import { checkWords, problemWords } from "./words";

const connection = { address: "http://127.0.0.1:8000", token: "the token of the test" };

/** What "Connect" says of the app's answer to `hello`. */
async function connectSays(): Promise<string> {
  const outcome = await hello(connection);
  return outcome.kind === "ok"
    ? "connected"
    : outcome.kind === "refused"
      ? outcome.detail
      : problemWords(outcome, connection.address);
}

function answers(response: () => Response) {
  fakeMediaToolkit({
    token: connection.token,
    answers: { "GET /api/extension/hello": response },
  });
}

describe("what each answer of the app to Connect is said as", () => {
  it("is connected where the app greets with protocol 1", async () => {
    fakeMediaToolkit({ token: connection.token });

    expect(await connectSays()).toBe("connected");
  });

  it.each([
    [
      "a 401 with the app's reason",
      tokenRefused,
      "The app did not take the token: That is not the token of this app.",
    ],
    [
      "a 401 without one, from something else",
      () => new Response("Unauthorized", { status: 401 }),
      "What answers at http://127.0.0.1:8000 is not Media Toolkit, or not one that takes sessions from this extension.",
    ],
    [
      "a 404: no such route",
      () => Response.json({ detail: "Not Found" }, { status: 404 }),
      "What answers at http://127.0.0.1:8000 is not Media Toolkit, or not one that takes sessions from this extension.",
    ],
    [
      "another app's greeting",
      () => Response.json({ app: "something else", protocol: 1 }),
      "What answers at http://127.0.0.1:8000 is not Media Toolkit, or not one that takes sessions from this extension.",
    ],
    [
      "a page that is no JSON",
      () => new Response("<!doctype html><title>Hello</title>"),
      "What answers at http://127.0.0.1:8000 is not Media Toolkit, or not one that takes sessions from this extension.",
    ],
    [
      "another version of the contract",
      () => Response.json({ app: "media-toolkit", protocol: 2 }),
      "The app speaks version 2 of the extension's contract, and this extension version 1: update the older of the two.",
    ],
    [
      "a failure of the app's, with its reason",
      () => Response.json({ detail: "The records cannot be read." }, { status: 500 }),
      "The app answered 500: The records cannot be read.",
    ],
    [
      "a failure without one",
      () => new Response("", { status: 502 }),
      "The app answered 502.",
    ],
  ])("%s", async (_, response, words) => {
    answers(response);

    expect(await connectSays()).toBe(words);
  });

  it("says that nothing answers where nothing does", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("NetworkError when attempting to fetch resource.");
    });

    expect(await connectSays()).toBe(
      "Nothing answers at http://127.0.0.1:8000. Is Media Toolkit running there?",
    );
  });

  it("says that the app did not answer in time", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });

    expect(await connectSays()).toBe(
      "Media Toolkit at http://127.0.0.1:8000 did not answer in time.",
    );
  });
});

describe("what the app's check of a session is said as", () => {
  /** What the tool says of the app's answer to a check of `onlyfans.com`. */
  async function checkSays(response: () => Response): Promise<string> {
    fakeMediaToolkit({
      token: connection.token,
      answers: { "POST /api/extension/sessions/onlyfans.com/check": response },
    });
    return checkWords(
      await checkSession(connection, "onlyfans.com"),
      connection.address,
    );
  }

  it.each<[Checked, string]>([
    [
      { signedIn: true, as: "the account of the test", detail: null },
      "Signed in as the account of the test.",
    ],
    [{ signedIn: true, as: null, detail: null }, "Signed in."],
    [
      { signedIn: false, as: null, detail: "The session has run out." },
      "Not signed in: The session has run out.",
    ],
    [
      { signedIn: null, as: null, detail: "The site could not be reached." },
      "Could not tell who is signed in: The site could not be reached.",
    ],
  ])("%j", async (checked, words) => {
    expect(await checkSays(() => Response.json(checked))).toBe(words);
  });

  it("says why the app did not check, where it cannot", async () => {
    const refused = () =>
      Response.json(
        { detail: "There is no session of onlyfans.com." },
        { status: 409 },
      );

    expect(await checkSays(refused)).toBe(
      "Not checked: There is no session of onlyfans.com.",
    );
  });
});

describe("the sites the app lists", () => {
  const site = {
    site: "onlyfans.com",
    wanted: true,
    saved: 1796378400.5,
    storage: ["bcTokenSha"],
    checks: true,
  };

  function lists(sites: unknown[]) {
    fakeMediaToolkit({
      token: connection.token,
      answers: { "GET /api/extension/sites": () => Response.json({ sites }) },
    });
    return listSites(connection);
  }

  it("reads what the session the app keeps lacks of the page, and nothing it does not know", async () => {
    expect(
      await lists([{ ...site, missing: ["bcTokenSha"], somethingNew: true }]),
    ).toEqual({ kind: "ok", value: [{ ...site, missing: ["bcTokenSha"] }] });
  });

  it("reads a site of an app older than the field as one that does not say it", async () => {
    expect(await lists([site])).toEqual({
      kind: "ok",
      value: [{ ...site, missing: null }],
    });
  });

  it("takes a list that is not of names as no answer it understands", async () => {
    expect(await lists([{ ...site, missing: "bcTokenSha" }])).toEqual({
      kind: "garbled",
    });
  });
});
