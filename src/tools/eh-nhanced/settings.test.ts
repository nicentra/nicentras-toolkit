import { describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";
import * as settings from "./settings";
import {
  DEFAULTS,
  QBITTORRENT_DEFAULTS,
  readOptions,
  readQbittorrent,
  readTransmission,
  TRANSMISSION_DEFAULTS,
} from "./settings";

describe("what the tool keeps", () => {
  it("is the script's defaults where nothing is kept", async () => {
    expect(await settings.getAll()).toEqual({
      artists: [],
      content: [],
      formats: [],
      languages: [],
      counts: {},
      options: { scoreSorting: true },
      // Whoever had Transmission set up before there was a choice keeps it.
      torrentApp: "transmission",
    });
    expect(await settings.getTransmission()).toEqual(TRANSMISSION_DEFAULTS);
  });

  it("is read by the script's rules, under the tool's own keys", async () => {
    await browser.storage.local.set({
      "ehNhanced.content": ["f:stockings", "stockings", "F:STOCKINGS", "m:muscle"],
      "ehNhanced.counts": { "F:Stockings": 2, broken: 1 },
      "ehNhanced.options": { scoreSorting: "no" },
    });

    expect(await settings.getAll()).toEqual({
      ...DEFAULTS,
      content: ["f:stockings", "m:muscle"],
      counts: { "f:stockings": 2 },
    });
  });

  it("is kept as its rule reads it", async () => {
    await settings.set("languages", ["l:korean", "korean", "f:x"]);

    expect(await browser.storage.local.get("ehNhanced.languages")).toEqual({
      "ehNhanced.languages": ["korean"],
    });
  });

  it("tells of a change, as its rule reads it", async () => {
    const heard = vi.fn();
    settings.watch("artists", heard);

    await browser.storage.local.set({
      "ehNhanced.artists": ["a:someone", "a:Someone"],
    });

    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith(["someone"]));
  });
});

it("takes an option only where it has its default's type", () => {
  expect(readOptions({ scoreSorting: false, other: 1 })).toEqual({
    scoreSorting: false,
  });
  expect(readOptions({ scoreSorting: 0 })).toEqual({ scoreSorting: true });
  expect(readOptions(null)).toEqual({ scoreSorting: true });
});

it("sends to Transmission where what is kept is no application", async () => {
  await browser.storage.local.set({ "ehNhanced.torrentApp": "constructor" });

  expect(await settings.get("torrentApp")).toBe("transmission");
});

it("keeps qBittorrent's settings beside Transmission's, each as they are while the other changes", async () => {
  await settings.setTransmission({ username: "me", password: "a made up password" });
  await settings.setQbittorrent({ apiKey: "a made up key", downloadDir: "/data" });
  await settings.set("torrentApp", "qbittorrent");

  expect(await settings.getTransmission()).toEqual({
    ...TRANSMISSION_DEFAULTS,
    username: "me",
    password: "a made up password",
  });
  expect(await settings.getQbittorrent()).toEqual({
    ...QBITTORRENT_DEFAULTS,
    apiKey: "a made up key",
    downloadDir: "/data",
  });
  expect(readQbittorrent({ url: " ", apiKey: 7 })).toEqual(QBITTORRENT_DEFAULTS);
});

describe("Transmission's settings", () => {
  it("take what is text, and the default address for an empty one", () => {
    expect(
      readTransmission({
        url: "  ",
        username: "me",
        password: 7,
        downloadDir: "/data",
      }),
    ).toEqual({ ...TRANSMISSION_DEFAULTS, username: "me", downloadDir: "/data" });
  });

  it("are changed in part, the others staying", async () => {
    await settings.setTransmission({ username: "me", password: "a made up password" });
    await settings.setTransmission({ downloadDir: "/data" });

    expect(await settings.getTransmission()).toEqual({
      ...TRANSMISSION_DEFAULTS,
      username: "me",
      password: "a made up password",
      downloadDir: "/data",
    });
  });

  it("are no value the page reads", () => {
    expect(settings.SETTING_NAMES).not.toContain("transmission");
  });
});
