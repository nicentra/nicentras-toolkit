import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { EhNhancedOptions } from "./Options";
import * as settings from "./settings";
import { DEFAULTS, TRANSMISSION_DEFAULTS } from "./settings";

/** A made-up password, which nothing may show or write out. */
const PASSWORD = "a made up password";

/** Whether Firefox lets the extension into the sites and to their API, as the page asks it. */
function leaveOnEHentai(granted: boolean) {
  vi.spyOn(promised.permissions, "contains").mockResolvedValue(granted);
  for (const event of [
    fakeBrowser.permissions.onAdded,
    fakeBrowser.permissions.onRemoved,
  ]) {
    vi.spyOn(event, "addListener").mockImplementation(() => undefined);
    vi.spyOn(event, "removeListener").mockImplementation(() => undefined);
  }
}

async function shown() {
  render(<EhNhancedOptions />);
  await screen.findByRole("switch", {
    name: "Sort tags by how often you searched them",
  });
}

const kept = () => settings.getAll();

/** A list's group, by its heading: "Content (2)". */
const group = (name: string) => screen.getByRole("group", { name: `Add to ${name}` });

/** The entries a list shows, as they read. */
const entries = (list: string) =>
  within(screen.getByRole("list", { name: list }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

/** Click the action of the question that is open. */
async function answer(action: string) {
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", { name: action }),
  );
}

beforeEach(async () => {
  leaveOnEHentai(true);
  await settings.setSome({
    artists: ["Someone", "Another One"],
    content: ["m:glasses", "f:stockings", "tag:rimjob"],
    formats: ["artbook"],
    counts: { "f:stockings": 4, "m:glasses": 1, "o:artbook": 2, "l:korean": 3 },
  });
});

it("turns the sorting by scores off", async () => {
  await shown();

  fireEvent.click(
    screen.getByRole("switch", { name: "Sort tags by how often you searched them" }),
  );

  await vi.waitFor(async () =>
    expect((await kept()).options).toEqual({ scoreSorting: false }),
  );
});

describe("the lists", () => {
  it("show each list by namespace and value, with its count and each tag's score", async () => {
    await shown();

    expect(screen.getByRole("heading", { name: "Content (3)" })).toBeInTheDocument();
    expect(entries("Content")).toEqual([
      "f:stockings4, searched 4 times",
      "m:glasses1, searched 1 time",
      "tag:rimjob",
    ]);
    expect(entries("Artists")).toEqual(["Another One", "Someone"]);
    expect(screen.getByRole("heading", { name: "Languages (0)" })).toBeInTheDocument();
  });

  it("add what is typed, separated by commas, by the list's rule", async () => {
    await shown();
    const field = within(group("content")).getByRole("textbox");

    fireEvent.change(field, {
      target: { value: "x:incest, F:Stockings, tag:big breasts" },
    });
    fireEvent.keyDown(field, { key: "Enter" });

    await vi.waitFor(async () =>
      expect((await kept()).content).toEqual([
        "m:glasses",
        "f:stockings",
        "tag:rimjob",
        "x:incest",
        "tag:big breasts",
      ]),
    );
    expect(field).toHaveValue("");
  });

  it("refuse what does not belong in the list, with the script's words, and keep nothing of it", async () => {
    await shown();
    const field = within(group("formats")).getByRole("textbox");

    fireEvent.change(field, { target: { value: "webtoon, l:korean" } });
    fireEvent.click(within(group("formats")).getByRole("button", { name: "Add" }));

    expect(within(group("formats")).getByRole("alert")).toHaveTextContent(
      "Expected plain values or o:value.",
    );
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect((await kept()).formats).toEqual(["artbook"]);
  });

  it("take an entry out", async () => {
    await shown();

    fireEvent.click(screen.getByRole("button", { name: "Remove a:Someone" }));

    await vi.waitFor(async () =>
      expect((await kept()).artists).toEqual(["Another One"]),
    );
  });

  it("are filtered all at once by what is typed", async () => {
    await shown();

    fireEvent.change(screen.getByRole("textbox", { name: "Filter all lists" }), {
      target: { value: "GLASS" },
    });

    expect(entries("Content")).toEqual(["m:glasses1, searched 1 time"]);
    expect(screen.queryByRole("list", { name: "Artists" })).not.toBeInTheDocument();
    expect(screen.getAllByText("No matches.")).toHaveLength(2);
    expect(screen.getByText("Empty.")).toBeInTheDocument();
  });

  it("reset the scores of one list after a question, and leave the others'", async () => {
    await shown();

    fireEvent.click(
      within(group("content")).getByRole("button", { name: "Reset scores" }),
    );
    expect(
      await screen.findByRole("dialog", {
        name: "Reset the search counts of all content tags?",
      }),
    ).toBeInTheDocument();
    await answer("Reset");

    await vi.waitFor(async () =>
      expect((await kept()).counts).toEqual({ "o:artbook": 2, "l:korean": 3 }),
    );
  });

  it("reset every score after a question", async () => {
    await shown();

    fireEvent.click(screen.getByRole("button", { name: "Reset all scores" }));
    expect(
      await screen.findByRole("dialog", {
        name: "Reset the search counts of all tags?",
      }),
    ).toBeInTheDocument();
    await answer("Reset");

    await vi.waitFor(async () => expect((await kept()).counts).toEqual({}));
  });

  it("empty a list after a question, its scores staying", async () => {
    await shown();

    fireEvent.click(
      within(group("content")).getByRole("button", { name: "Clear list" }),
    );
    expect(
      await screen.findByRole("dialog", {
        name: "Remove all 3 entries from the content list?",
      }),
    ).toBeInTheDocument();
    await answer("Empty the list");

    await vi.waitFor(async () => expect((await kept()).content).toEqual([]));
    expect((await kept()).counts).toHaveProperty("f:stockings", 4);
  });

  it("keep everything where the question is answered with Cancel", async () => {
    await shown();

    fireEvent.click(
      within(group("artists")).getByRole("button", { name: "Clear list" }),
    );
    await answer("Cancel");

    expect((await kept()).artists).toEqual(["Someone", "Another One"]);
  });

  it("show a tag added in an E-Hentai tab without a reload", async () => {
    await shown();

    await settings.set("languages", ["korean"]);

    expect(
      await screen.findByRole("heading", { name: "Languages (1)" }),
    ).toBeInTheDocument();
    expect(entries("Languages")).toEqual(["korean3, searched 3 times"]);
  });
});

describe("the import from the user script", () => {
  const VALUES = {
    nexh_artists: JSON.stringify(["Someone", "From The Script"]),
    nexh_tag_counts: JSON.stringify({ "f:stockings": 1, "x:incest": 5 }),
    nexh_options: JSON.stringify({ scoreSorting: false }),
    nexh_transmission: JSON.stringify({
      url: "http://127.0.0.1:9091/transmission/rpc",
      username: "someone",
      password: PASSWORD,
      downloadDir: "",
    }),
  };

  it("says what it found, and keeps it only on Import, merged", async () => {
    await shown();
    const field = screen.getByRole("textbox", { name: "Tampermonkey's values" });

    fireEvent.change(field, { target: { value: JSON.stringify(VALUES) } });
    fireEvent.click(screen.getByRole("button", { name: "Read" }));

    expect(
      screen.getByText(
        "Found 2 artists, 2 scores, the options, and the Transmission settings. Its options and Transmission settings take the place of those here.",
      ),
    ).toBeInTheDocument();
    // The password is only in the field the owner pasted it into.
    const page = document.body.cloneNode(true) as HTMLElement;
    page.querySelector("textarea")?.remove();
    expect(page).not.toHaveTextContent(PASSWORD);
    expect((await kept()).options.scoreSorting).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Import" }));

    await vi.waitFor(async () =>
      expect(await kept()).toEqual({
        ...DEFAULTS,
        artists: ["Someone", "Another One", "From The Script"],
        content: ["m:glasses", "f:stockings", "tag:rimjob"],
        formats: ["artbook"],
        counts: {
          "f:stockings": 4,
          "m:glasses": 1,
          "o:artbook": 2,
          "l:korean": 3,
          "x:incest": 5,
        },
        options: { scoreSorting: false },
      }),
    );
    expect(
      await screen.findByText(
        "Imported 1 artist, 2 scores, the options, and the Transmission settings.",
      ),
    ).toBeInTheDocument();
    expect(await settings.getTransmission()).toEqual({
      url: "http://127.0.0.1:9091/transmission/rpc",
      username: "someone",
      password: PASSWORD,
      downloadDir: "",
    });
    expect(document.body).not.toHaveTextContent(PASSWORD);
  });

  it("puts the lists and the scores it has in the place of those kept, where it is asked to", async () => {
    await shown();

    fireEvent.change(screen.getByRole("textbox", { name: "Tampermonkey's values" }), {
      target: { value: JSON.stringify(VALUES) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Read" }));
    const how = screen.getByRole("combobox", { name: "Its lists and scores" });
    fireEvent.click(how);
    const replace = await screen.findByRole("option", {
      name: "Replace yours with them",
    });
    fireEvent.pointerDown(replace, { pointerType: "mouse" });
    fireEvent.pointerUp(replace, { pointerType: "mouse" });
    fireEvent.click(replace);
    await vi.waitFor(() => expect(how).toHaveTextContent("Replace yours with them"));
    fireEvent.click(screen.getByRole("button", { name: "Import" }));

    await vi.waitFor(async () =>
      expect(await kept()).toMatchObject({
        artists: ["Someone", "From The Script"],
        content: ["m:glasses", "f:stockings", "tag:rimjob"],
        counts: { "f:stockings": 1, "x:incest": 5 },
      }),
    );
  });

  it("says why it found nothing", async () => {
    await shown();
    const field = screen.getByRole("textbox", { name: "Tampermonkey's values" });

    fireEvent.change(field, { target: { value: '{"savedSearches": []}' } });
    fireEvent.click(screen.getByRole("button", { name: "Read" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "No lists, scores or settings of EH nHanced are in it.",
    );
    expect(field).toHaveAttribute("aria-invalid", "true");
  });
});

it("exports the script's file, without the password", async () => {
  await settings.setTransmission({ username: "someone", password: PASSWORD });
  const made = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:the-file");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => undefined);
  await shown();

  fireEvent.click(screen.getByRole("button", { name: "Export" }));

  await vi.waitFor(() => expect(click).toHaveBeenCalled());
  const [[blob]] = made.mock.calls as [[Blob]];
  const file = await blob.text();
  expect(file).not.toContain(PASSWORD);
  expect(JSON.parse(file)).toMatchObject({
    version: 1,
    artists: ["Someone", "Another One"],
    transmission: {
      url: TRANSMISSION_DEFAULTS.url,
      username: "someone",
      downloadDir: "",
    },
  });
  const link = click.mock.contexts[0] as HTMLAnchorElement;
  expect(link.download).toMatch(/^nexh-settings-\d{4}-\d{2}-\d{2}\.json$/);
});

describe("the leave to run on the sites", () => {
  it("says nothing where Firefox gives it", async () => {
    await shown();

    expect(
      screen.queryByRole("button", { name: "Allow it on E-Hentai" }),
    ).not.toBeInTheDocument();
  });

  it("is asked for again from the click itself, with the API's, where it was taken away", async () => {
    leaveOnEHentai(false);
    const request = vi.spyOn(promised.permissions, "request").mockResolvedValue(true);
    await shown();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Firefox does not let the extension into e-hentai.org and exhentai.org",
    );
    fireEvent.click(screen.getByRole("button", { name: "Allow it on E-Hentai" }));

    // Firefox asks the owner only for a request made while it handles the click.
    expect(request).toHaveBeenCalledWith({
      origins: [
        "https://e-hentai.org/*",
        "https://exhentai.org/*",
        "https://api.e-hentai.org/*",
      ],
    });
    await vi.waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});
