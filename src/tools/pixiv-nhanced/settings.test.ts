import { describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import * as settings from "./settings";
import { DEFAULTS, readSetting } from "./settings";

describe("the settings", () => {
  it("are pixiv's own link and a follow, until changed", async () => {
    expect(await settings.getAll()).toEqual({
      linkHost: "www.pixiv.net",
      follow: true,
    });
    expect(DEFAULTS).toEqual({ linkHost: "www.pixiv.net", follow: true });
  });

  it("are kept under the tool's name", async () => {
    await settings.setSome({ linkHost: "www.phixiv.net", follow: false });

    expect(await fakeBrowser.storage.local.get(null)).toEqual({
      "pixivNhanced.linkHost": "www.phixiv.net",
      "pixivNhanced.follow": false,
    });
  });

  it("take only an address the link may go to", () => {
    expect(readSetting("linkHost", "www.phixiv.net")).toBe("www.phixiv.net");
    const others = [
      "pixiv.net",
      "phixiv.net",
      "WWW.PIXIV.NET",
      "www.ppxiv.net",
      "",
      1,
      null,
    ];
    expect(others.map((value) => readSetting("linkHost", value))).toEqual(
      others.map(() => "www.pixiv.net"),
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
    await fakeBrowser.storage.local.set({ "pixivNhanced.linkHost": "phixiv.net" });

    expect(await settings.get("linkHost")).toBe("www.pixiv.net");
  });
});
