// @vitest-environment node
import { describe, expect, it } from "vitest";
import { type BuiltManifest, updateManifest } from "./updates.ts";

const DIGEST = "ab".repeat(32);

/** A built manifest as WXT writes it, as far as a release goes by it. */
function built(
  gecko: object = {},
  version: string | undefined = "0.2.0",
): BuiltManifest {
  return {
    version,
    browser_specific_settings: {
      gecko: {
        id: "toolkit@example.dev",
        update_url:
          "https://github.com/someone/toolkit/releases/latest/download/updates.json",
        strict_min_version: "142.0",
        ...gecko,
      },
    },
  };
}

describe("the update manifest of a release", () => {
  it("offers the built version, signed, from the releases the extension looks in", () => {
    expect(updateManifest(built(), DIGEST)).toEqual({
      addons: {
        "toolkit@example.dev": {
          updates: [
            {
              version: "0.2.0",
              update_link:
                "https://github.com/someone/toolkit/releases/download/v0.2.0/nicentras-toolkit-0.2.0.xpi",
              update_hash: `sha256:${DIGEST}`,
              applications: { gecko: { strict_min_version: "142.0" } },
            },
          ],
        },
      },
    });
  });

  it("names no oldest Firefox where the extension names none", () => {
    const { addons } = updateManifest(built({ strict_min_version: undefined }), DIGEST);
    expect(addons["toolkit@example.dev"]?.updates).toStrictEqual([
      {
        version: "0.2.0",
        update_link:
          "https://github.com/someone/toolkit/releases/download/v0.2.0/nicentras-toolkit-0.2.0.xpi",
        update_hash: `sha256:${DIGEST}`,
      },
    ]);
  });

  it.each([
    ["names no version", built({}, ""), "no version"],
    ["names no update_url", built({ update_url: undefined }), "no update_url"],
    [
      "asks another site than GitHub",
      built({ update_url: "https://example.com/a/b/releases/latest/download/u.json" }),
      "not the file of a repository's newest release",
    ],
    [
      "asks for a file that is not the newest release's",
      built({ update_url: "https://github.com/someone/toolkit/raw/main/updates.json" }),
      "not the file of a repository's newest release",
    ],
    [
      "asks without TLS",
      built({
        update_url:
          "http://github.com/someone/toolkit/releases/latest/download/updates.json",
      }),
      "not the file of a repository's newest release",
    ],
    ["names no id", built({ id: undefined }), "no id"],
  ])("is not written for a build that %s", (_what, manifest, why) => {
    expect(() => updateManifest(manifest, DIGEST)).toThrow(why);
  });

  it("is not written with what is no digest of the signed build", () => {
    expect(() => updateManifest(built(), "sha256:abc")).toThrow("not a SHA-256");
  });
});
