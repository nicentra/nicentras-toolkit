import { describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import * as settings from "./settings";
import { DEFAULTS, readSetting } from "./settings";

describe("the settings", () => {
  it("are pixiv's own link, a follow, and a preview that opens, until changed", async () => {
    const defaults = {
      linkHost: "www.pixiv.net",
      follow: true,
      hoverPreview: true,
      hoverDelay: 1000,
      crossPage: true,
      preloadRange: 5,
      imageQuality: "auto",
      tagTranslations: true,
      leftOff: true,
    };
    expect(await settings.getAll()).toEqual(defaults);
    expect(DEFAULTS).toEqual(defaults);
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

  it("hold the preview's numbers within their bounds, and take no other word for one", () => {
    const delays = [0, 250.4, 20_000, -1, "300", "soon", null];
    expect(delays.map((value) => readSetting("hoverDelay", value))).toEqual([
      0, 250, 10_000, 0, 300, 1000, 1000,
    ]);
    expect([0, 4, 11, -2, "x"].map((v) => readSetting("preloadRange", v))).toEqual([
      0, 4, 10, 0, 5,
    ]);
    expect(
      ["original", "auto", "regular", 1].map((v) => readSetting("imageQuality", v)),
    ).toEqual(["original", "auto", "auto", "auto"]);
  });

  it("are read through their rule, as written by hand", async () => {
    await fakeBrowser.storage.local.set({ "pixivNhanced.linkHost": "phixiv.net" });

    expect(await settings.get("linkHost")).toBe("www.pixiv.net");
  });
});
