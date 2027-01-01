import { describe, expect, it, vi } from "vitest";
import { promised } from "../../test/browser";
import { leaveFor, mayReach, takeAddress } from "./address";

describe("an address the owner gives", () => {
  const DEFAULT = "http://localhost:9091/transmission/rpc";
  const WORDS = { example: DEFAULT, credentials: "No user name in it, please." };

  it.each([
    ["", DEFAULT],
    ["  ", DEFAULT],
    [
      " http://nas.local:9091/transmission/rpc ",
      "http://nas.local:9091/transmission/rpc",
    ],
    ["https://seedbox.example/rpc", "https://seedbox.example/rpc"],
  ])("takes %j as %s", (typed, url) => {
    expect(takeAddress(typed, DEFAULT, WORDS)).toEqual({ ok: true, url });
  });

  it.each([
    ["nas.local:9091", "Only an http:// or https:// address is taken."],
    ["ftp://nas.local/rpc", "Only an http:// or https:// address is taken."],
    ["no address", `"no address" is no address: type one such as ${DEFAULT}.`],
    ["http://owner:secret@nas.local:9091/rpc", WORDS.credentials],
  ])("refuses %j", (typed, reason) => {
    expect(takeAddress(typed, DEFAULT, WORDS)).toEqual({ ok: false, reason });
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
