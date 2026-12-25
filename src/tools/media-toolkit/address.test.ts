import { describe, expect, it } from "vitest";
import { DEFAULT_ADDRESS, leaveFor, takeAddress } from "./address";

describe("an address on this machine, or an https:// one, is taken as its origin", () => {
  it.each([
    [DEFAULT_ADDRESS, "http://127.0.0.1:8000"],
    ["127.0.0.1:18123", "http://127.0.0.1:18123"],
    ["localhost:8000", "http://localhost:8000"],
    ["  http://LOCALHOST:8000/  ", "http://localhost:8000"],
    ["http://[::1]:8000", "http://[::1]:8000"],
    ["http://127.0.0.1:8000/settings#extension", "http://127.0.0.1:8000"],
    ["http://127.1:8000", "http://127.0.0.1:8000"],
    ["http://127.0.0.1", "http://127.0.0.1"],
    ["https://127.0.0.1:8000", "https://127.0.0.1:8000"],
    ["https://media-toolkit.example/", "https://media-toolkit.example"],
    [
      "https://media-toolkit.example:8443/settings",
      "https://media-toolkit.example:8443",
    ],
    ["media-toolkit.example", "https://media-toolkit.example"],
    ["192.168.1.5:8443", "https://192.168.1.5:8443"],
  ])("%s is %s", (typed, address) => {
    expect(takeAddress(typed)).toEqual({ ok: true, address });
  });
});

describe("any other address is refused, with the reason", () => {
  it.each([
    ["", "Type the address"],
    ["   ", "Type the address"],
    ["not an address", "is not an address"],
    ["ftp://127.0.0.1", "starts with https:// or http://"],
    ["http://192.168.1.5:8000", "has to start with https://"],
    ["http://127.0.0.2:8000", "has to start with https://"],
    ["http://localhost.example.com:8000", "has to start with https://"],
    ["http://media-toolkit.example", "has to start with https://"],
    ["http://someone:something@127.0.0.1:8000", "no user name"],
    ["https://someone:something@media-toolkit.example", "no user name"],
  ])("%j", (typed, reason) => {
    const taken = takeAddress(typed);
    expect(taken.ok).toBe(false);
    if (!taken.ok) expect(taken.reason).toContain(reason);
  });
});

it("asks leave for the address's host alone, without its port, which no match pattern has", () => {
  expect(leaveFor("https://media-toolkit.example:8443")).toEqual([
    "https://media-toolkit.example/*",
  ]);
  // As the manifest has it: Firefox asks nothing for it.
  expect(leaveFor("http://[::1]:8000")).toEqual(["http://[::1]/*"]);
});
