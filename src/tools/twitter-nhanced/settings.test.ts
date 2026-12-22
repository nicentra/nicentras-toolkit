import { describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import * as settings from "./settings";
import { DEFAULTS, readSetting } from "./settings";

describe("the settings", () => {
  it("are x.com's link and a follow, until changed", async () => {
    expect(await settings.getAll()).toEqual({ linkHost: "x.com", follow: true });
    expect(DEFAULTS).toEqual({ linkHost: "x.com", follow: true });
  });

  it("are kept under the tool's name", async () => {
    await settings.setSome({ linkHost: "fixvx.com", follow: false });

    expect(await fakeBrowser.storage.local.get(null)).toEqual({
      "twitterNhanced.linkHost": "fixvx.com",
      "twitterNhanced.follow": false,
    });
  });

  it("take only an address the link may go to", () => {
    expect(readSetting("linkHost", "fixupx.com")).toBe("fixupx.com");
    const others = ["twitter.com", "vxtwitter.com", "X.COM", "", 1, null];
    expect(others.map((value) => readSetting("linkHost", value))).toEqual(
      others.map(() => "x.com"),
    );
  });

  it("follow unless the follow was turned off", () => {
    expect(readSetting("follow", false)).toBe(false);
    const others = [true, undefined, null, "false", 0];
    expect(others.map((value) => readSetting("follow", value))).toEqual(
      others.map(() => true),
    );
  });

  it("are read through their rule, as written by hand", async () => {
    await fakeBrowser.storage.local.set({ "twitterNhanced.linkHost": "nitter.net" });

    expect(await settings.get("linkHost")).toBe("x.com");
  });
});
