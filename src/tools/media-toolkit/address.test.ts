import { describe, expect, it } from "vitest";
import { DEFAULT_ADDRESS, takeAddress } from "./address";

describe("an address on this machine is taken as its origin", () => {
  it.each([
    [DEFAULT_ADDRESS, "http://127.0.0.1:8000"],
    ["127.0.0.1:18123", "http://127.0.0.1:18123"],
    ["localhost:8000", "http://localhost:8000"],
    ["  http://LOCALHOST:8000/  ", "http://localhost:8000"],
    ["http://[::1]:8000", "http://[::1]:8000"],
    ["http://127.0.0.1:8000/settings#extension", "http://127.0.0.1:8000"],
    ["http://127.1:8000", "http://127.0.0.1:8000"],
    ["http://127.0.0.1", "http://127.0.0.1"],
  ])("%s is %s", (typed, address) => {
    expect(takeAddress(typed)).toEqual({ ok: true, address });
  });
});

describe("any other address is refused, with the reason", () => {
  it.each([
    ["", "Type the address"],
    ["   ", "Type the address"],
    ["not an address", "is not an address"],
    ["https://127.0.0.1:8000", "starts with http://"],
    ["ftp://127.0.0.1", "starts with http://"],
    ["http://192.168.1.5:8000", "on this machine"],
    ["http://127.0.0.2:8000", "on this machine"],
    ["http://localhost.example.com:8000", "on this machine"],
    ["http://media-toolkit.local:8000", "on this machine"],
    ["http://someone:something@127.0.0.1:8000", "no user name"],
  ])("%j", (typed, reason) => {
    const taken = takeAddress(typed);
    expect(taken.ok).toBe(false);
    if (!taken.ok) expect(taken.reason).toContain(reason);
  });
});
