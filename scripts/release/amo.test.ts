// @vitest-environment node
import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { type Asking, Failure, pickUp } from "./amo.ts";

const ID = "toolkit@example.dev";
const KEY = { issuer: "user:12345:67", secret: "a made up secret of the test" };
const VERSION_ADDRESS = `https://addons.mozilla.org/api/v5/addons/addon/${ID}/versions/v0.3.0/`;
const FILE_ADDRESS =
  "https://addons.mozilla.org/firefox/downloads/file/4567/toolkit-0.3.0.xpi";
const PAGE = "https://addons.mozilla.org/en-US/developers/addon/toolkit/versions/1234";
/** The signed build, as the add-on site serves it. */
const SIGNED = new TextEncoder().encode("PK the signed build");
const SIGNED_SHA = createHash("sha256").update(SIGNED).digest("hex");

/** A version as the add-on site's Version Detail answers it to the add-on's author. */
function version(file: object = {}, fields: object = {}) {
  return {
    id: 1234,
    approval_notes: "",
    channel: "unlisted",
    compatibility: { firefox: { min: "142.0", max: "*" } },
    edit_url: PAGE,
    file: {
      id: 4567,
      created: "2026-12-21T12:00:00Z",
      hash: `sha256:${SIGNED_SHA}`,
      is_mozilla_signed_extension: false,
      optional_permissions: [],
      host_permissions: ["https://example.com/*"],
      permissions: ["storage"],
      data_collection_permissions: [],
      optional_data_collection_permissions: [],
      size: SIGNED.length,
      status: "public",
      url: FILE_ADDRESS,
      ...file,
    },
    is_disabled: false,
    is_source_editable: true,
    license: null,
    release_notes: null,
    reviewed: null,
    is_strict_compatibility_enabled: false,
    source: null,
    version: "0.3.0",
    ...fields,
  };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const NOT_FOUND = () => json(404, { detail: "Not found." });

/**
 * The add-on site in place of `fetch`: each question about the version is
 * answered by the next of `answers` (the last one again once they run out),
 * and the file by `file`. Writes down what was asked, and with which token.
 */
function addOnSite(answers: (() => Response)[], file = () => new Response(SIGNED)) {
  const asked: { address: string; token: string | undefined }[] = [];
  let next = 0;
  const get = (async (input: URL | RequestInfo, init?: RequestInit) => {
    const address = input instanceof Request ? input.url : input.toString();
    const authorization = new Headers(init?.headers).get("Authorization");
    asked.push({ address, token: authorization?.replace(/^JWT /, "") });
    if (address === VERSION_ADDRESS) {
      const answer = answers[Math.min(next, answers.length - 1)];
      next += 1;
      if (!answer) throw new Error("no answer");
      return answer();
    }
    if (address === FILE_ADDRESS) return file();
    return NOT_FOUND();
  }) as typeof fetch;
  return { get, asked };
}

/** A clock in the test's hands: sleeping moves it on. */
function clock() {
  const state = { time: 1_800_000_000_000, slept: [] as number[] };
  return {
    state,
    now: () => state.time,
    sleep: async (ms: number) => {
      state.slept.push(ms);
      state.time += ms;
    },
  };
}

function asking(get: typeof fetch, more: Partial<Asking> = {}): Asking {
  const { now, sleep } = clock();
  return {
    id: ID,
    version: "0.3.0",
    key: KEY,
    waitFor: 0,
    fetch: get,
    now,
    sleep,
    say: () => undefined,
    ...more,
  };
}

/** The words a `Failure` gives, which the run shows. */
async function failure(promise: Promise<unknown>) {
  const error: unknown = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(Failure);
  return (error as Failure).message;
}

describe("asking Mozilla's add-on site for a version", () => {
  it("asks for the version by its number, with a token of the key", async () => {
    const site = addOnSite([NOT_FOUND]);
    await pickUp(asking(site.get, { now: () => 1_800_000_000_000 }));

    expect(site.asked.map(({ address }) => address)).toEqual([VERSION_ADDRESS]);
    const [head, body, signature] = (site.asked[0]?.token ?? "").split(".");
    // A JWT signed with the secret (HMAC-SHA256), as the API's documentation asks.
    expect(JSON.parse(Buffer.from(head ?? "", "base64url").toString())).toEqual({
      alg: "HS256",
      typ: "JWT",
    });
    expect(signature).toBe(
      createHmac("sha256", KEY.secret).update(`${head}.${body}`).digest("base64url"),
    );
    const claims = JSON.parse(Buffer.from(body ?? "", "base64url").toString());
    expect(claims).toEqual({
      iss: KEY.issuer,
      jti: expect.any(String),
      iat: 1_800_000_000,
      exp: 1_800_000_300,
    });
  });

  it("gives each question a nonce of its own", async () => {
    const site = addOnSite([
      () => json(200, version({ status: "unreviewed" })),
      NOT_FOUND,
    ]);
    await pickUp(asking(site.get, { waitFor: 60_000 }));

    const nonces = site.asked.map(
      ({ token }) =>
        JSON.parse(Buffer.from(token?.split(".")[1] ?? "", "base64url").toString()).jti,
    );
    expect(new Set(nonces).size).toBe(2);
  });

  it("has the build signed where the site has no such version", async () => {
    const site = addOnSite([NOT_FOUND]);
    await expect(pickUp(asking(site.get))).resolves.toEqual({ state: "absent" });
    expect(site.asked).toHaveLength(1);
  });

  it("takes the signed build where the version is approved, with the token", async () => {
    const site = addOnSite([() => json(200, version())]);
    const found = await pickUp(asking(site.get));

    expect(found).toEqual({
      state: "signed",
      name: "toolkit-0.3.0.xpi",
      bytes: SIGNED,
    });
    expect(site.asked.map(({ address }) => address)).toEqual([
      VERSION_ADDRESS,
      FILE_ADDRESS,
    ]);
    expect(site.asked[1]?.token).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
  });

  it("refuses a download that is not the file the site names", async () => {
    const site = addOnSite(
      [() => json(200, version())],
      () => new Response("PK another build"),
    );
    expect(await failure(pickUp(asking(site.get)))).toMatch(/SHA-256 differs/);
  });

  it("says so where the signed build does not come", async () => {
    const site = addOnSite(
      [() => json(200, version())],
      () => new Response("", { status: 503 }),
    );
    expect(await failure(pickUp(asking(site.get)))).toBe(
      "Mozilla's add-on site has 0.3.0 signed, but answered 503 for its file. Start the run's failed jobs again later.",
    );
  });

  it("sends the key to no other host than the add-on site's", async () => {
    const site = addOnSite([
      () => json(200, version({ url: "https://files.example.com/toolkit-0.3.0.xpi" })),
    ]);
    expect(await failure(pickUp(asking(site.get)))).toMatch(
      /does not understand: its file is at https:\/\/files\.example\.com/,
    );
    expect(site.asked).toHaveLength(1);
  });
});

describe("a version waiting at Mozilla for approval", () => {
  const waiting = () => json(200, version({ status: "unreviewed" }));

  it("is waited for, and its signed build taken once it is approved", async () => {
    const { state, now, sleep } = clock();
    const site = addOnSite([waiting, waiting, () => json(200, version())]);
    const said: string[] = [];
    const found = await pickUp(
      asking(site.get, {
        waitFor: 1_500_000,
        every: 15_000,
        now,
        sleep,
        say: (line) => said.push(line),
      }),
    );

    expect(found.state).toBe("signed");
    expect(state.slept).toEqual([15_000, 15_000]);
    expect(said).toEqual([
      "0.3.0 is on Mozilla's add-on site, waiting for approval: waiting for it up to 25 minutes.",
    ]);
  });

  it("stops the run once the wait is up, and says to start it again once approved", async () => {
    const { state, now, sleep } = clock();
    const start = state.time;
    const site = addOnSite([waiting]);
    const words = await failure(
      pickUp(asking(site.get, { waitFor: 100_000, every: 30_000, now, sleep })),
    );

    expect(words).toBe(
      `0.3.0 is on Mozilla's add-on site, waiting for approval still after 2 minutes more. A review by hand can take a day or longer. Once its page says it is approved (${PAGE}), start the run's failed jobs again: the run then takes the signed build from there.`,
    );
    // Never past the wait, and asked once more at its end.
    expect(state.slept).toEqual([30_000, 30_000, 30_000, 10_000]);
    expect(state.time - start).toBe(100_000);
    expect(site.asked).toHaveLength(5);
  });

  it("is asked about once where nothing is to be waited for", async () => {
    const site = addOnSite([waiting]);
    expect(await failure(pickUp(asking(site.get, { waitFor: 0 })))).toMatch(
      /^0\.3\.0 is on Mozilla's add-on site, waiting for approval\. A review by hand/,
    );
    expect(site.asked).toHaveLength(1);
  });
});

describe("what the run does not go on from", () => {
  it("a version whose file is disabled: rejected, or disabled since", async () => {
    const site = addOnSite([() => json(200, version({ status: "disabled" }))]);
    expect(await failure(pickUp(asking(site.get)))).toBe(
      `0.3.0 is on Mozilla's add-on site, but its file is disabled: a review rejected it, or it was disabled since (${PAGE}). Mozilla signs a version once, so this release has no signed build: put right what was refused and release the next version.`,
    );
    expect(site.asked).toHaveLength(1);
  });

  it.each([
    [
      "a key the site refuses",
      () =>
        json(401, {
          detail: "Incorrect authentication credentials.",
          code: "ERROR_DECODING_SIGNATURE",
        }),
      /refused the key \(401: Incorrect authentication credentials\.\)/,
    ],
    [
      "a key of another account",
      () => json(403, { detail: "You do not have permission to perform this action." }),
      /refused the key \(403/,
    ],
    [
      "the site in maintenance",
      () => json(503, { error: "Some features are temporarily disabled" }),
      /answered 503 when asked for 0\.3\.0\. Start the run's failed jobs again later\./,
    ],
    [
      "a page that is no JSON",
      () => new Response("<html>", { status: 200 }),
      /does not understand: it is no version/,
    ],
    [
      "another version",
      () => json(200, version({}, { version: "0.2.9" })),
      /about "0\.2\.9"/,
    ],
    [
      "a version without its file",
      () => json(200, version({}, { file: null })),
      /has no file/,
    ],
    [
      "a status it does not know",
      () => json(200, version({ status: "rejected" })),
      /its file is "rejected"/,
    ],
    [
      "a signed file without its hash",
      () => json(200, version({ hash: "" })),
      /no SHA-256/,
    ],
  ])("%s", async (_, answer, words) => {
    const site = addOnSite([answer]);
    expect(await failure(pickUp(asking(site.get)))).toMatch(words);
    expect(site.asked).toHaveLength(1);
  });

  it("a site that cannot be reached", async () => {
    const site = addOnSite([
      () => {
        throw new TypeError("fetch failed");
      },
    ]);
    expect(await failure(pickUp(asking(site.get)))).toBe(
      "Mozilla's add-on site could not be reached (fetch failed). Start the run's failed jobs again later.",
    );
  });
});
