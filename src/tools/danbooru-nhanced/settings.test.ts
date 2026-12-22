import { describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import {
  clampInt,
  DEFAULTS,
  isScriptName,
  isSettingName,
  get,
  getAll,
  readSavedSearches,
  readSetting,
  readToolbarItems,
  readVolume,
  SETTING_NAMES,
  set,
  setSome,
  watch,
} from "./settings";

/** The bar's controls written short: an id, and a dash before it where it is hidden. */
const short = (items: { id: string; visible: boolean }[]) =>
  items.map(({ id, visible }) => (visible ? id : `-${id}`)).join(" ");

describe("the script's rules", () => {
  it("starts from the script's defaults where nothing is kept", () => {
    expect(DEFAULTS).toEqual({
      savedSearches: [],
      toolbarItems: [
        "order",
        "rating",
        "date",
        "favorites",
        "spacer",
        "preview",
        "sound",
        "saved",
      ].map((id) => ({ id, visible: true })),
      tagButtons: true,
      hoverPreview: true,
      hoverDelay: 1000,
      crossPage: true,
      preloadRange: 5,
      imageQuality: "auto",
      sound: false,
      volume: 1,
      loopVideos: true,
      galleryMode: false,
      // The tool's own, not the script's (#76).
      followOnPixiv: true,
    });
  });

  it("keeps the follow on pixiv apart from the script's twelve values", () => {
    expect(SETTING_NAMES.filter(isScriptName)).toHaveLength(12);
    expect(isScriptName("followOnPixiv")).toBe(false);
    expect(isSettingName("followOnPixiv")).toBe(true);
  });

  it.each([
    ["a number within the bounds", 300, 300],
    ["a number written as text", "450", 450],
    ["a fraction, rounded", 12.6, 13],
    ["below the bounds, the least", -5, 0],
    ["above them, the most", 99_999, 10_000],
    ["no number, the fallback", "soon", 1000],
    ["null, as the script's Number(null)", null, 0],
  ])("takes a whole number in bounds: %s", (_, value, read) => {
    expect(clampInt(value, 0, 10_000, 1000)).toBe(read);
  });

  it("bounds the hover delay and the preloading as the script does", () => {
    expect(readSetting("hoverDelay", 20_000)).toBe(10_000);
    expect(readSetting("hoverDelay", undefined)).toBe(1000);
    expect(readSetting("preloadRange", 40)).toBe(20);
    expect(readSetting("preloadRange", "x")).toBe(5);
  });

  it("starts a switch where the script starts it: only off is off, only on is on", () => {
    expect(readSetting("tagButtons", "no")).toBe(true);
    expect(readSetting("tagButtons", false)).toBe(false);
    expect(readSetting("hoverPreview", 0)).toBe(true);
    expect(readSetting("sound", "yes")).toBe(false);
    expect(readSetting("sound", true)).toBe(true);
    expect(readSetting("galleryMode", 1)).toBe(false);
  });

  it("takes only the original as another image quality than auto", () => {
    expect(readSetting("imageQuality", "original")).toBe("original");
    expect(readSetting("imageQuality", "ORIGINAL")).toBe("auto");
    expect(readSetting("imageQuality", 3)).toBe("auto");
  });

  it("keeps the volume between 0 and 1, and is full where it is no number", () => {
    expect(readVolume(0.4)).toBe(0.4);
    expect(readVolume(7)).toBe(1);
    expect(readVolume(-1)).toBe(0);
    expect(readVolume("loud")).toBe(1);
  });

  it("reads saved searches with a query, and a name only where it is text", () => {
    expect(
      readSavedSearches([
        { name: "Cats", query: "two_cats" },
        { query: "lighthouse" },
        { name: 7, query: "red_scarf" },
        { name: "No query" },
        null,
        "two_cats",
      ]),
    ).toEqual([
      { name: "Cats", query: "two_cats" },
      { name: "", query: "lighthouse" },
      { name: "", query: "red_scarf" },
    ]);
    expect(readSavedSearches({ name: "Cats", query: "two_cats" })).toEqual([]);
  });

  it.each([
    [
      "nothing kept is the default order, every one shown",
      null,
      "order rating date favorites spacer preview sound saved",
    ],
    [
      "the order and what is hidden are kept",
      [
        { id: "saved", visible: true },
        { id: "order", visible: false },
        { id: "rating", visible: true },
        { id: "date", visible: true },
        { id: "favorites", visible: true },
        { id: "spacer", visible: false },
        { id: "preview", visible: true },
        { id: "sound", visible: true },
      ],
      "saved -order rating date favorites -spacer preview sound",
    ],
    [
      "an id it does not know is passed over, and one twice counts the first time",
      [{ id: "gone" }, { id: "date", visible: false }, { id: "date" }, "order", null],
      "-date order rating favorites spacer preview sound saved",
    ],
    [
      "those the list lacks are appended, shown",
      [{ id: "saved" }, { id: "rating", visible: false }],
      "saved -rating order date favorites spacer preview sound",
    ],
    [
      "only false hides",
      [{ id: "order", visible: 0 }],
      "order rating date favorites spacer preview sound saved",
    ],
  ])("reads the bar's controls: %s", (_, kept, read) => {
    expect(short(readToolbarItems(kept))).toBe(read);
  });
});

describe("what is kept", () => {
  it("reads every value through its rule, whatever is in the storage", async () => {
    await fakeBrowser.storage.local.set({
      "danbooruNhanced.hoverDelay": "250",
      "danbooruNhanced.imageQuality": "huge",
      "danbooruNhanced.toolbarItems": [{ id: "saved" }],
      "mediaToolkit.token": "another tool's",
    });
    const all = await getAll();
    expect(all.hoverDelay).toBe(250);
    expect(all.imageQuality).toBe("auto");
    expect(all.toolbarItems[0]).toEqual({ id: "saved", visible: true });
    expect(all.toolbarItems).toHaveLength(8);
    expect(all.volume).toBe(1);
    expect(await get("tagButtons")).toBe(true);
  });

  it("keeps a value as its rule reads it, under the tool's own key", async () => {
    await set("hoverDelay", 123_456);
    expect(await fakeBrowser.storage.local.get("danbooruNhanced.hoverDelay")).toEqual({
      "danbooruNhanced.hoverDelay": 10_000,
    });
    await setSome({ tagButtons: false, preloadRange: -2 });
    expect(await get("tagButtons")).toBe(false);
    expect(await get("preloadRange")).toBe(0);
  });

  it("hears a change made elsewhere, as its rule reads it", async () => {
    const heard: boolean[] = [];
    const stop = watch("tagButtons", (on) => heard.push(on));
    await fakeBrowser.storage.local.set({ "danbooruNhanced.tagButtons": false });
    await fakeBrowser.storage.local.set({ "danbooruNhanced.tagButtons": "yes" });
    stop();
    await fakeBrowser.storage.local.set({ "danbooruNhanced.tagButtons": false });
    expect(heard).toEqual([false, true]);
  });
});
