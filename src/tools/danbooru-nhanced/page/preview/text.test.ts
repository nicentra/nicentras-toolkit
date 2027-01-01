import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COMMENTARY,
  notesOn,
  postsPage,
  showDanbooru,
  type StandInPost,
} from "../../../../test/danbooru";
import { danbooruApi } from "../../../../test/danbooru-api";
import { stubDanbooru } from "../../../../test/danbooru-fetch";
import * as settings from "../../settings";
import { start } from "../main";

let stop: AbortController;

beforeEach(() => {
  stop = new AbortController();
  sessionStorage.clear();
  // happy-dom measures nothing: a stage in which words without a size fit.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1280);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(850);
});
afterEach(() => stop.abort());

/** The preview open on post 1001, with `text` put into the posts first. */
async function preview(text: Record<number, Partial<StandInPost>>) {
  showDanbooru(postsPage({ tags: "red_scarf" }));
  const api = danbooruApi();
  for (const [id, more] of Object.entries(text))
    Object.assign(api.posts.get(Number(id)) ?? {}, more);
  stubDanbooru({ api });
  const { lightbox } = await start({ signal: stop.signal });
  const open = async () => {
    lightbox.open(document.querySelector("#post_1001") as HTMLElement);
    await shows(1001);
  };
  await open();
  return { lightbox, open };
}

const shows = (id: number) =>
  vi.waitFor(() =>
    expect(document.querySelector<HTMLElement>(".dbx-lb-media")?.dataset.postId).toBe(
      String(id),
    ),
  );
const press = (key: string, more = {}) =>
  fireEvent.keyDown(document.body, { key, ...more });
const button = () => screen.queryByRole("button", { name: /^Text/ });
const PANEL = { name: "The picture’s text" };
const panel = () => screen.queryByRole("group", PANEL);
/** The notes' words as they stand over the picture. */
const words = () =>
  [...document.querySelectorAll<HTMLElement>(".dbx-lb-note-words")]
    .filter((one) => !one.closest("[hidden]"))
    .map((one) => one.textContent);

describe("the button Text", () => {
  it("is there where the post has active notes or its artist's words, with the number of notes", async () => {
    const note = {
      id: 1,
      x: 10,
      y: 10,
      width: 100,
      height: 100,
      body: "Hi",
      is_active: true,
    };
    await preview({
      1001: {
        notes: [note, { ...note, is_active: false }, { ...note, body: "<img src=x>" }],
      },
      1002: { artist_commentary: COMMENTARY },
      1003: {
        notes: [{ ...note, is_active: false }],
        artist_commentary: {
          original_title: "",
          original_description: " ",
          translated_title: "",
          translated_description: "",
        },
      },
    });

    expect(button()).toHaveTextContent(/^Text1$/);
    press("d");
    await shows(1002);
    expect(button()).toHaveTextContent(/^Text$/);
    press("d");
    await shows(1003);
    expect(button()).toBeNull();
    // Nor does its key do anything there.
    press("r");
    expect(await settings.get("showText")).toBe(false);
  });

  it("shows the text with R, for the next post and the next opening as well, and is kept", async () => {
    const { lightbox, open } = await preview({
      1001: { notes: notesOn(1, 1200, 1600), artist_commentary: COMMENTARY },
      1002: { notes: notesOn(2, 1600, 1200) },
    });
    expect(words()).toEqual([]);
    expect(panel()).toBeNull();

    press("r");
    press("r", { repeat: true });
    expect(button()).toHaveAttribute("aria-pressed", "true");
    expect(words()).toEqual(["The boat leaves at six. We still have time."]);
    expect(panel()).toHaveTextContent("Artist’s words, translatedAt the harbour");
    await vi.waitFor(async () => expect(await settings.get("showText")).toBe(true));

    press("d");
    await shows(1002);
    expect(words()).toHaveLength(2);
    expect(panel()).toBeNull();
    lightbox.close();
    await open();
    expect(words()).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: /^Text/ }));
    expect(words()).toEqual([]);
    expect(panel()).toBeNull();
    expect(button()).toHaveAttribute("aria-pressed", "false");
  });

  it("follows a change made on the options page while the preview is open", async () => {
    await preview({ 1001: { notes: notesOn(1, 1200, 1600) } });

    await settings.set("showText", true);

    await vi.waitFor(() => expect(words()).toHaveLength(1));
  });
});

describe("the artist's words", () => {
  async function said(more: Partial<typeof COMMENTARY>) {
    await settings.set("showText", true);
    await preview({
      1001: {
        artist_commentary: {
          original_title: "Im Hafen",
          original_description: "Eine kurze Seite.",
          translated_title: "",
          translated_description: "",
          ...more,
        },
      },
    });
    const at = screen.getByRole("group", PANEL);
    return [
      within(at).getByRole("heading").textContent,
      ...[...at.querySelectorAll(".dbx-lb-commentary > div")].map(
        (part) => part.textContent,
      ),
    ];
  }

  it("are the original where nothing is translated", async () => {
    expect(await said({})).toEqual(["Artist’s words", "Im Hafen", "Eine kurze Seite."]);
  });

  it("are the original for the one that is not translated", async () => {
    expect(await said({ translated_description: "A short page." })).toEqual([
      "Artist’s words, translated",
      "Im Hafen",
      "A short page.",
    ]);
  });
});

describe("notes whose words do not fit beside them", () => {
  it("are numbered, their words in the panel in the same order, and at a place as the pointer rests on it", async () => {
    // Words higher than the stage fit nowhere.
    const rect = (width: number, height: number) => new DOMRect(0, 0, width, height);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      return this.matches(".dbx-lb-note-words") ? rect(200, 2000) : rect(0, 0);
    });
    await settings.set("showText", true);
    await preview({
      1001: { notes: notesOn(3, 1200, 1600), artist_commentary: COMMENTARY },
    });

    expect(words()).toEqual([]);
    const rows = within(screen.getByRole("group", PANEL))
      .getAllByRole("listitem")
      .map((row) => [...row.children].map((part) => part.textContent));
    expect(rows).toEqual([
      ["1", "The boat leaves at six. We still have time."],
      ["2", "You said that yesterday too."],
      ["3", "Whoa..."],
    ]);
    expect(
      [...document.querySelectorAll(".dbx-lb-note")].map((place) => place.textContent),
    ).toEqual(["1", "2", "3"]);
    expect(
      within(screen.getByRole("group", PANEL))
        .getAllByRole("heading")
        .map((heading) => heading.textContent),
    ).toEqual(["Text in the picture", "Artist’s words, translated"]);
  });
});
