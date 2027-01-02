import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { EhNhancedOptions } from "./Options";
import { noteSent, SENT } from "./sent";
import * as settings from "./settings";
import { DEFAULTS, TRANSMISSION_DEFAULTS } from "./settings";

/** A made-up password, which nothing may show or write out. */
const PASSWORD = "a made up password";

/** The leave Firefox gives at install: the sites, their API and tracker, and this machine's hosts. */
const AT_INSTALL = [
  "https://e-hentai.org/*",
  "https://exhentai.org/*",
  "https://api.e-hentai.org/*",
  "https://ehtracker.org/*",
  "http://127.0.0.1/*",
  "http://localhost/*",
  "http://[::1]/*",
];

/**
 * Whether Firefox lets the extension into the sites, to their API and their
 * tracker, as the page asks it; and which other hosts it may reach, beside
 * this machine's, which it always may.
 */
function leaveOnEHentai(granted: boolean, others: string[] = []) {
  const given = new Set([
    ...AT_INSTALL.filter((origin) => granted || origin.startsWith("http://")),
    ...others,
  ]);
  vi.spyOn(promised.permissions, "contains").mockImplementation(async ({ origins }) =>
    (origins ?? []).every((origin) => given.has(origin)),
  );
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

  it("are filtered all at once by the page's search, as by the script's filter", async () => {
    await shown();

    fireEvent.change(screen.getByRole("textbox", { name: "Filter the settings" }), {
      target: { value: "GLASS" },
    });

    expect(entries("Content")).toEqual(["m:glasses1, searched 1 time"]);
    expect(group("content")).toBeVisible();
    expect(
      screen
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(["Content (3)"]);
    expect(screen.queryByRole("list", { name: "Artists" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("textbox", { name: "Filter all lists" }),
    ).not.toBeInTheDocument();
  });

  it("show an entry added while the page's search holds something", async () => {
    await shown();
    fireEvent.change(screen.getByRole("textbox", { name: "Filter the settings" }), {
      target: { value: "glass" },
    });
    const field = within(group("content")).getByRole("textbox");

    fireEvent.change(field, { target: { value: "x:incest" } });
    fireEvent.keyDown(field, { key: "Enter" });

    await vi.waitFor(() =>
      expect(entries("Content")).toEqual(["m:glasses1, searched 1 time", "x:incest"]),
    );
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

  it("is asked for again from the click itself, with the API's and the tracker's, where it was taken away", async () => {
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
        "https://ehtracker.org/*",
      ],
    });
    await vi.waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});

describe("Transmission's settings", () => {
  /** The group, by its heading. */
  const transmission = () =>
    screen.getByRole("heading", { name: "Sending torrents" }).closest("div")
      ?.parentElement as HTMLElement;
  const field = (name: string) =>
    // The field, not its row, which the label names too.
    within(transmission()).getByLabelText<HTMLInputElement>(name, {
      selector: "input",
    });

  /** Type into a field and leave it, as the owner does. */
  function typeInto(name: string, value: string) {
    const input = field(name);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
  }

  async function shownWithTransmission() {
    // Asked again before a test of the connection, where the page does not know yet that it is given.
    vi.spyOn(promised.permissions, "request").mockResolvedValue(true);
    await shown();
    await vi.waitFor(() => expect(field("RPC address")).toHaveValue());
  }

  it("shows what is kept, the password in a password field, never as text", async () => {
    await settings.setTransmission({
      url: "http://127.0.0.1:9091/transmission/rpc",
      username: "owner",
      password: PASSWORD,
      downloadDir: "/downloads",
    });
    await shownWithTransmission();

    expect(field("RPC address")).toHaveValue("http://127.0.0.1:9091/transmission/rpc");
    expect(field("User name")).toHaveValue("owner");
    expect(field("Download folder")).toHaveValue("/downloads");
    const password = field("Password");
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("autocomplete", "new-password");
    expect(document.body).not.toHaveTextContent(PASSWORD);
    expect(
      within(transmission()).getByText(
        "Kept unencrypted in the extension's storage, and left out of exports.",
      ),
    ).toBeInTheDocument();
    expect(field("User name")).toHaveAttribute(
      "placeholder",
      "Only if authentication is enabled",
    );
    expect(field("Download folder")).toHaveAttribute(
      "placeholder",
      "Transmission default",
    );
  });

  it("keeps each field on leaving it, trimmed but for the password", async () => {
    await shownWithTransmission();

    typeInto("RPC address", "  http://127.0.0.1:9091/transmission/rpc ");
    typeInto("User name", " owner ");
    typeInto("Password", ` ${PASSWORD} `);
    typeInto("Download folder", " /downloads/galleries ");

    await vi.waitFor(async () =>
      expect(await settings.getTransmission()).toEqual({
        url: "http://127.0.0.1:9091/transmission/rpc",
        username: "owner",
        password: ` ${PASSWORD} `,
        downloadDir: "/downloads/galleries",
      }),
    );
    expect(field("RPC address")).toHaveValue("http://127.0.0.1:9091/transmission/rpc");
  });

  it("keeps a field on Enter", async () => {
    await shownWithTransmission();
    const input = field("User name");

    fireEvent.change(input, { target: { value: "owner" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await vi.waitFor(async () =>
      expect((await settings.getTransmission()).username).toBe("owner"),
    );
  });

  it("refuses an address that is no address under its field, and keeps nothing of it", async () => {
    await shownWithTransmission();

    typeInto("RPC address", "nas.local:9091");

    const reason = within(transmission()).getByRole("alert");
    expect(reason).toHaveTextContent("Only an http:// or https:// address is taken.");
    expect(field("RPC address")).toHaveAttribute("aria-invalid", "true");
    expect(field("RPC address")).toHaveAccessibleDescription(
      "Only an http:// or https:// address is taken.",
    );
    expect((await settings.getTransmission()).url).toBe(TRANSMISSION_DEFAULTS.url);

    typeInto("RPC address", "");

    expect(within(transmission()).queryByRole("alert")).not.toBeInTheDocument();
    expect(field("RPC address")).toHaveValue(TRANSMISSION_DEFAULTS.url);
  });

  it("shows a change made elsewhere, and keeps what is being typed in another field", async () => {
    await shownWithTransmission();
    fireEvent.change(field("User name"), { target: { value: "being typed" } });

    await settings.setTransmission({ downloadDir: "/from/an/import" });

    await vi.waitFor(() =>
      expect(field("Download folder")).toHaveValue("/from/an/import"),
    );
    expect(field("User name")).toHaveValue("being typed");
  });

  it("asks for the leave to reach an address Firefox has not given it, from the click", async () => {
    await settings.setTransmission({ url: "http://nas.local:9091/transmission/rpc" });
    await shownWithTransmission();
    const request = vi.spyOn(promised.permissions, "request").mockResolvedValue(true);

    expect(
      await within(transmission()).findByText(
        /Firefox does not let the extension reach Transmission at this address yet/,
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(transmission()).getByRole("button", { name: "Allow it" }));

    expect(request).toHaveBeenCalledWith({ origins: ["http://nas.local/*"] });
    await vi.waitFor(() =>
      expect(
        within(transmission()).queryByRole("button", { name: "Allow it" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("says nothing of the leave where the address is this machine's", async () => {
    await shownWithTransmission();

    expect(
      within(transmission()).queryByRole("button", { name: "Allow it" }),
    ).not.toBeInTheDocument();
  });

  it("tests the connection with the fields as they stand, and says what Transmission answered", async () => {
    const ask = vi.spyOn(promised.runtime, "sendMessage").mockResolvedValue({
      connected: true,
      words: "Connected to Transmission 4.1.0 (JSON-RPC).",
    });
    await shownWithTransmission();
    fireEvent.change(field("User name"), { target: { value: "owner" } });

    fireEvent.click(
      within(transmission()).getByRole("button", { name: "Test connection" }),
    );

    expect(
      await within(transmission()).findByText(
        "Connected to Transmission 4.1.0 (JSON-RPC).",
      ),
    ).toBeInTheDocument();
    expect(ask).toHaveBeenCalledWith({
      tool: "eh-nhanced",
      ask: "testTorrentApp",
      app: "transmission",
    });
    expect((await settings.getTransmission()).username).toBe("owner");
  });

  it("asks for the leave first, from the click itself, where the address has none", async () => {
    const ask = vi.spyOn(promised.runtime, "sendMessage").mockResolvedValue({
      connected: false,
      words: "The extension may not reach that address yet: allow it first.",
    });
    await shownWithTransmission();
    const request = vi.spyOn(promised.permissions, "request").mockResolvedValue(false);
    fireEvent.change(field("RPC address"), {
      target: { value: "https://seedbox.example/transmission/rpc" },
    });

    fireEvent.click(
      within(transmission()).getByRole("button", { name: "Test connection" }),
    );

    // Firefox asks the owner only for a request made while it handles the click.
    expect(request).toHaveBeenCalledWith({ origins: ["https://seedbox.example/*"] });
    expect(
      await within(transmission()).findByText(
        "The extension may not reach that address yet: allow it first.",
      ),
    ).toBeInTheDocument();
    expect(ask).toHaveBeenCalledOnce();
    expect((await settings.getTransmission()).url).toBe(
      "https://seedbox.example/transmission/rpc",
    );
  });

  it("says where the background script did not answer the test", async () => {
    vi.spyOn(promised.runtime, "sendMessage").mockRejectedValue(new Error("gone"));
    await shownWithTransmission();

    fireEvent.click(
      within(transmission()).getByRole("button", { name: "Test connection" }),
    );

    expect(
      await within(transmission()).findByText(
        "The extension's background script did not answer.",
      ),
    ).toBeInTheDocument();
  });
});

describe("the torrent application", () => {
  /** A made-up API key, which nothing may show or write out. */
  const KEY = "a made up key";
  const sending = () =>
    screen.getByRole("heading", { name: "Sending torrents" }).closest("div")
      ?.parentElement as HTMLElement;
  const field = (name: string) =>
    within(sending()).findByLabelText<HTMLInputElement>(name, { selector: "input" });
  const chosen = () => screen.getByRole("combobox", { name: "Torrent application" });

  /** Choose `app` in the list, as the pointer does. */
  async function choose(app: string) {
    fireEvent.click(chosen());
    const item = await screen.findByRole("option", { name: app });
    fireEvent.pointerDown(item, { pointerType: "mouse" });
    fireEvent.pointerUp(item, { pointerType: "mouse" });
    fireEvent.click(item);
  }

  async function typeInto(name: string, value: string) {
    const input = await field(name);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
  }

  it("is Transmission until the owner chooses the other one, with its settings below it", async () => {
    await shown();

    expect(chosen()).toHaveTextContent("Transmission");
    expect(await field("RPC address")).toBeInTheDocument();
    expect(within(sending()).queryByLabelText("API key")).toBeNull();

    await choose("qBittorrent");

    expect(await field("API key")).toHaveAttribute("type", "password");
    expect(await field("Address")).toHaveValue("http://localhost:8080");
    expect(within(sending()).queryByLabelText("RPC address")).toBeNull();
    await vi.waitFor(async () =>
      expect(await settings.get("torrentApp")).toBe("qbittorrent"),
    );
  });

  it("keeps the settings of each while the other one is chosen", async () => {
    await settings.setTransmission({ username: "owner", password: PASSWORD });
    await shown();
    await choose("qBittorrent");
    await typeInto("API key", ` ${KEY} `);
    await typeInto("Download folder", "/downloads/galleries");
    await vi.waitFor(async () =>
      expect(await settings.getQbittorrent()).toEqual({
        url: "http://localhost:8080",
        apiKey: KEY,
        downloadDir: "/downloads/galleries",
      }),
    );

    await choose("Transmission");

    expect(await field("User name")).toHaveValue("owner");
    expect(await field("Password")).toHaveValue(PASSWORD);
    expect(await field("Download folder")).toHaveValue("");
    await choose("qBittorrent");
    expect(await field("API key")).toHaveValue(KEY);
    expect(await field("Download folder")).toHaveValue("/downloads/galleries");
    expect(document.body).not.toHaveTextContent(KEY);
  });

  it("says where qBittorrent's key is", async () => {
    await settings.set("torrentApp", "qbittorrent");
    await shown();

    await field("API key");

    expect(
      within(sending()).getByText(
        /In qBittorrent 5\.2 or newer, under Tools, Options, WebUI, API Key/,
      ),
    ).toBeInTheDocument();
  });

  it("asks for the leave to reach qBittorrent, and tests its connection", async () => {
    await settings.set("torrentApp", "qbittorrent");
    const ask = vi.spyOn(promised.runtime, "sendMessage").mockResolvedValue({
      connected: true,
      words: "Connected to qBittorrent 5.3.2.",
    });
    await shown();
    await field("Address");
    const request = vi.spyOn(promised.permissions, "request").mockResolvedValue(true);
    fireEvent.change(await field("Address"), {
      target: { value: "https://torrents.example" },
    });
    fireEvent.change(await field("API key"), { target: { value: KEY } });

    fireEvent.click(within(sending()).getByRole("button", { name: "Test connection" }));

    expect(request).toHaveBeenCalledWith({ origins: ["https://torrents.example/*"] });
    expect(
      await within(sending()).findByText("Connected to qBittorrent 5.3.2."),
    ).toBeInTheDocument();
    expect(ask).toHaveBeenCalledWith({
      tool: "eh-nhanced",
      ask: "testTorrentApp",
      app: "qbittorrent",
    });
    expect((await settings.getQbittorrent()).apiKey).toBe(KEY);
  });

  it("says nothing of the one's test once the other one is chosen", async () => {
    let end: (answer: unknown) => void = () => undefined;
    vi.spyOn(promised.runtime, "sendMessage").mockReturnValue(
      new Promise((resolve) => {
        end = resolve;
      }),
    );
    vi.spyOn(promised.permissions, "request").mockResolvedValue(true);
    await shown();
    await field("RPC address");
    fireEvent.click(within(sending()).getByRole("button", { name: "Test connection" }));
    await within(sending()).findByText("Connecting…");

    await choose("qBittorrent");
    await field("API key");
    end({ connected: false, words: "Could not reach Transmission." });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(screen.queryByText("Could not reach Transmission.")).toBeNull();
    expect(screen.queryByText("Connecting…")).toBeNull();
  });
});

describe("the galleries that were sent", () => {
  const row = () => screen.getByRole("group", { name: "Galleries you sent" });

  it("are counted, as they are sent meanwhile too", async () => {
    await shown();
    expect(await within(row()).findByText("0 galleries")).toBeInTheDocument();
    expect(within(row()).getByRole("button", { name: "Forget them" })).toBeDisabled();

    await noteSent("1234567");

    expect(await within(row()).findByText("1 gallery")).toBeInTheDocument();
  });

  it("are forgotten once asked, and not before", async () => {
    await noteSent("1234567");
    await noteSent("1300002");
    await shown();
    await within(row()).findByText("2 galleries");

    fireEvent.click(within(row()).getByRole("button", { name: "Forget them" }));
    await answer("Cancel");
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await SENT.count()).toBe(2);
    fireEvent.click(within(row()).getByRole("button", { name: "Forget them" }));
    await answer("Forget them");

    expect(await within(row()).findByText("0 galleries")).toBeInTheDocument();
    expect(await SENT.count()).toBe(0);
  });
});
