import { describe, expect, it, vi } from "vitest";
import { fakeMediaToolkit, tokenRefused } from "../../test/fake-media-toolkit";
import { hello } from "./app";
import { problemWords } from "./words";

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
