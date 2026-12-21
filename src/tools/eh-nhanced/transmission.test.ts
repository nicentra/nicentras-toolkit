import { describe, expect, it, vi } from "vitest";
import { promised } from "../../test/browser";
import { fakeTransmission } from "../../test/fake-transmission";
import { type Transmission, TRANSMISSION_DEFAULTS } from "./settings";
import {
  bytesToBase64,
  Failure,
  leaveFor,
  mayReach,
  rpc,
  speaksJsonRpc,
  takeAddress,
} from "./transmission";

/** A made-up password, which nothing may say. */
const PASSWORD = "a made up password";

/**
 * Settings of a Transmission of its own for each test: what the RPC knows
 * of an address (its session id, its protocol) lasts as long as the
 * background script does.
 */
let port = 9000;
function settingsOf(changes: Partial<Transmission> = {}): Transmission {
  return {
    ...TRANSMISSION_DEFAULTS,
    url: `http://localhost:${++port}/transmission/rpc`,
    ...changes,
  };
}

const bodies = (arrived: { body: string }[]) =>
  arrived.map((arrival) => JSON.parse(arrival.body) as Record<string, unknown>);

describe("Transmission's RPC", () => {
  it("speaks JSON-RPC 2.0 to a Transmission whose RPC is of version 6, after its 409", async () => {
    const settings = settingsOf();
    const transmission = fakeTransmission(settings.url, { rpcVersion: "6.0.0" });

    const result = await rpc(settings, "session_get", { fields: ["version"] });

    expect(result).toEqual({ version: "4.1.0 (stand-in)" });
    expect(speaksJsonRpc(settings.url)).toBe(true);
    const [first, second] = bodies(transmission.arrived);
    // The first is in the old protocol: which one it speaks is not known yet.
    expect(first).toEqual({
      method: "session-get",
      arguments: { fields: ["version"] },
    });
    expect(second).toEqual({
      jsonrpc: "2.0",
      method: "session_get",
      params: { fields: ["version"] },
      id: expect.any(Number),
    });
    expect(transmission.arrived.map((arrival) => arrival.sessionId)).toEqual([
      null,
      "the session id of the stand-in",
    ]);
  });

  it("speaks the old protocol, with its kebab-case names, to an older Transmission", async () => {
    const settings = settingsOf();
    const transmission = fakeTransmission(settings.url, {
      rpcVersion: "5.4.0",
      version: "4.0.6 (stand-in)",
    });

    const result = await rpc(settings, "torrent_add", {
      metainfo: "ZGU=",
      download_dir: "/downloads/galleries",
    });

    expect(speaksJsonRpc(settings.url)).toBe(false);
    expect(bodies(transmission.arrived).at(-1)).toEqual({
      method: "torrent-add",
      arguments: { metainfo: "ZGU=", "download-dir": "/downloads/galleries" },
    });
    // Its answer's names come back in snake_case.
    expect(result).toHaveProperty("torrent_added");
    expect(transmission.added).toEqual([
      { metainfo: "ZGU=", downloadDir: "/downloads/galleries" },
    ]);
  });

  it("keeps the session id of an address, and asks again only when it is refused", async () => {
    const settings = settingsOf();
    const transmission = fakeTransmission(settings.url);

    await rpc(settings, "session_get");
    await rpc(settings, "session_get");

    expect(transmission.arrived.map((arrival) => arrival.sessionId)).toEqual([
      null,
      "the session id of the stand-in",
      "the session id of the stand-in",
    ]);
  });

  it("signs in with Basic authentication where a user name or a password is set", async () => {
    const settings = settingsOf({ username: "owner", password: PASSWORD });
    const transmission = fakeTransmission(settings.url, {
      username: "owner",
      password: PASSWORD,
    });

    await rpc(settings, "session_get");

    expect(transmission.arrived[0]?.authorization).toBe(
      `Basic ${btoa(`owner:${PASSWORD}`)}`,
    );
  });

  it("sends no authentication, and none of the browser's cookies, where none is set", async () => {
    const settings = settingsOf();
    const transmission = fakeTransmission(settings.url);

    await rpc(settings, "session_get");

    expect(transmission.arrived[0]?.authorization).toBeNull();
    expect(transmission.requests[0]?.init).toMatchObject({
      method: "POST",
      credentials: "omit",
    });
  });

  it("says a JSON-RPC error in Transmission's words", async () => {
    const settings = settingsOf();
    fakeTransmission(settings.url, { renameFails: "Invalid argument" });

    await expect(
      rpc(settings, "torrent_rename_path", { ids: [1], path: "a", name: "b" }),
    ).rejects.toThrow(new Failure("Invalid argument"));
  });

  it("says an error of the old protocol as the script does", async () => {
    const settings = settingsOf();
    fakeTransmission(settings.url, {
      rpcVersion: "5.4.0",
      renameFails: "Invalid argument",
    });

    await expect(
      rpc(settings, "torrent_rename_path", { ids: [1], path: "a", name: "b" }),
    ).rejects.toThrow(new Failure("Transmission: Invalid argument"));
  });

  it.each([
    [401, "Transmission rejected the username or password."],
    [403, "Transmission refused the request (HTTP 403); check its RPC whitelist."],
    [502, "Transmission responded with HTTP 502."],
  ])("says an answer of HTTP %i as the script does", async (status, words) => {
    vi.stubGlobal("fetch", async () => new Response("", { status }));

    await expect(rpc(settingsOf(), "session_get")).rejects.toThrow(new Failure(words));
  });

  it("says that an answer that is no JSON is not Transmission's", async () => {
    vi.stubGlobal("fetch", async () => new Response("<html>Not here</html>"));

    await expect(rpc(settingsOf(), "session_get")).rejects.toThrow(
      new Failure("Transmission returned invalid JSON; check the RPC URL."),
    );
  });

  it("says a 409 without a session id", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 409 }));

    await expect(rpc(settingsOf(), "session_get")).rejects.toThrow(
      new Failure("Transmission did not return a session id."),
    );
  });

  it("gives up after three refusals of the session id", async () => {
    const answer = vi.fn(
      async () =>
        new Response("", {
          status: 409,
          headers: { "X-Transmission-Session-Id": "another every time" },
        }),
    );
    vi.stubGlobal("fetch", answer);

    await expect(rpc(settingsOf(), "session_get")).rejects.toThrow(
      new Failure("Transmission kept rejecting the session id."),
    );
    expect(answer).toHaveBeenCalledTimes(3);
  });

  it("says that Transmission could not be reached, with nothing of its settings", async () => {
    const settings = settingsOf({ username: "owner", password: PASSWORD });
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("NetworkError when attempting to fetch resource.");
    });

    const failed = await rpc(settings, "session_get").catch((error: unknown) => error);

    expect(failed).toEqual(new Failure("Could not reach Transmission."));
    expect(String(failed)).not.toContain(settings.url);
    expect(String(failed)).not.toContain(PASSWORD);
  });
});

describe("an address of Transmission", () => {
  const DEFAULT = TRANSMISSION_DEFAULTS.url;

  it.each([
    ["", DEFAULT],
    ["  ", DEFAULT],
    [
      " http://nas.local:9091/transmission/rpc ",
      "http://nas.local:9091/transmission/rpc",
    ],
    ["https://seedbox.example/rpc", "https://seedbox.example/rpc"],
  ])("takes %j as %s", (typed, url) => {
    expect(takeAddress(typed, DEFAULT)).toEqual({ ok: true, url });
  });

  it.each([
    ["nas.local:9091", "Only an http:// or https:// address is taken."],
    ["ftp://nas.local/rpc", "Only an http:// or https:// address is taken."],
    ["no address", `"no address" is no address: type one such as ${DEFAULT}.`],
    [
      "http://owner:secret@nas.local:9091/rpc",
      "Give the user name and the password in their own fields, not in the address.",
    ],
  ])("refuses %j", (typed, reason) => {
    expect(takeAddress(typed, DEFAULT)).toEqual({ ok: false, reason });
  });

  it("needs the leave of its host, at any port", () => {
    expect(leaveFor("http://nas.local:9091/transmission/rpc")).toEqual([
      "http://nas.local/*",
    ]);
    expect(leaveFor("https://[::1]:9091/rpc")).toEqual(["https://[::1]/*"]);
    expect(leaveFor("nas.local")).toBeNull();
  });

  it("is reached where Firefox gives the leave of its host", async () => {
    const contains = vi
      .spyOn(promised.permissions, "contains")
      .mockImplementation(async ({ origins }) => origins?.[0] === "http://localhost/*");

    expect(await mayReach(DEFAULT)).toBe(true);
    expect(await mayReach("http://nas.local:9091/transmission/rpc")).toBe(false);
    expect(await mayReach("no address")).toBe(false);
    expect(contains).toHaveBeenCalledTimes(2);
  });
});

describe("bytes in base64", () => {
  it("are written a slice at a time, the same as at once", () => {
    const bytes = Uint8Array.from({ length: 0x8000 * 2 + 5 }, (_, at) => at % 256);

    expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString("base64"));
  });
});
