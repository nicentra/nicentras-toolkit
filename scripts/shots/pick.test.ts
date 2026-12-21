// @vitest-environment node
import { describe, expect, it } from "vitest";
import { duplicateIds, fileOf, isFileOf, type Named, pick } from "./pick.ts";

const STATES: Named[] = [
  { tool: "media-toolkit", name: "not-connected", page: "popup" },
  { tool: "media-toolkit", name: "not-connected", page: "options" },
  { tool: "media-toolkit", name: "sent", page: "options" },
  { tool: "danbooru-nhanced", name: "preview", page: "site" },
  { tool: "danbooru-nhanced", name: "preview-tags", page: "site" },
];

const ids = (states: Named[]) =>
  states.map(({ tool, name, page }) => `${tool}.${name}.${page}`);

describe("pick", () => {
  it("picks every state, in the list's order, where nothing is named", () => {
    expect(pick(STATES, [])).toEqual({ picked: STATES, unknown: [] });
  });

  it("picks the states of a tool, of a name or of a page", () => {
    expect(ids(pick(STATES, ["danbooru-nhanced"]).picked)).toEqual([
      "danbooru-nhanced.preview.site",
      "danbooru-nhanced.preview-tags.site",
    ]);
    expect(ids(pick(STATES, ["not-connected"]).picked)).toEqual([
      "media-toolkit.not-connected.popup",
      "media-toolkit.not-connected.options",
    ]);
    expect(ids(pick(STATES, ["options"]).picked)).toEqual([
      "media-toolkit.not-connected.options",
      "media-toolkit.sent.options",
    ]);
  });

  it("picks by a state's id, where * stands for anything, and a name alone is no part of another", () => {
    expect(ids(pick(STATES, ["media-toolkit.not-connected.popup"]).picked)).toEqual([
      "media-toolkit.not-connected.popup",
    ]);
    expect(ids(pick(STATES, ["*.preview*"]).picked)).toEqual([
      "danbooru-nhanced.preview.site",
      "danbooru-nhanced.preview-tags.site",
    ]);
    expect(ids(pick(STATES, ["preview"]).picked)).toEqual([
      "danbooru-nhanced.preview.site",
    ]);
    // A dot is a dot, not any character.
    expect(pick(STATES, ["media-toolkit.sent-options"]).picked).toEqual([]);
  });

  it("picks each state once, in the list's order, whatever order the words are in", () => {
    expect(ids(pick(STATES, ["sent", "media-toolkit"]).picked)).toEqual([
      "media-toolkit.not-connected.popup",
      "media-toolkit.not-connected.options",
      "media-toolkit.sent.options",
    ]);
  });

  it("says which words pick nothing, so that a typo is not a run of nothing", () => {
    expect(pick(STATES, ["sent", "prevew", "eh-nhanced"])).toEqual({
      picked: [STATES[2]],
      unknown: ["prevew", "eh-nhanced"],
    });
  });
});

describe("the pictures' files", () => {
  const sent = STATES[2] as Named;

  it("are named by tool, state and page, then the window, so that they sort so", () => {
    expect(fileOf(sent, "narrow")).toBe("media-toolkit.sent.options-narrow.png");
    expect(fileOf(STATES[0] as Named, "")).toBe(
      "media-toolkit.not-connected.popup.png",
    );
    const files = [
      fileOf(STATES[3] as Named, ""),
      fileOf(sent, "wide"),
      fileOf(STATES[0] as Named, ""),
      fileOf(sent, "narrow"),
      fileOf(STATES[1] as Named, "narrow"),
    ].toSorted();
    expect(files).toEqual([
      "danbooru-nhanced.preview.site.png",
      "media-toolkit.not-connected.options-narrow.png",
      "media-toolkit.not-connected.popup.png",
      "media-toolkit.sent.options-narrow.png",
      "media-toolkit.sent.options-wide.png",
    ]);
  });

  it("are a state's own, and not those of a state whose name begins with its", () => {
    const preview = STATES[3] as Named;
    expect(isFileOf(preview, "danbooru-nhanced.preview.site.png")).toBe(true);
    expect(isFileOf(preview, "danbooru-nhanced.preview.site.failed.png")).toBe(true);
    expect(isFileOf(preview, "danbooru-nhanced.preview-tags.site.png")).toBe(false);
    expect(isFileOf(sent, "media-toolkit.sent.options-wide.png")).toBe(true);
  });
});

describe("duplicateIds", () => {
  it("names the ids that two states share, which no command line could tell apart", () => {
    expect(duplicateIds(STATES)).toEqual([]);
    expect(duplicateIds([...STATES, { ...(STATES[2] as Named) }])).toEqual([
      "media-toolkit.sent.options",
    ]);
  });
});
