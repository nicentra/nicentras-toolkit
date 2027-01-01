import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { App } from "./App";

/** The origins Firefox does not let the extension into. */
let missing: string[];

beforeEach(() => {
  missing = [];
  vi.spyOn(promised.permissions, "contains").mockImplementation(
    async ({ origins = [] }) => !origins.some((origin) => missing.includes(origin)),
  );
  for (const event of [
    fakeBrowser.permissions.onAdded,
    fakeBrowser.permissions.onRemoved,
  ]) {
    vi.spyOn(event, "addListener").mockImplementation(() => undefined);
    vi.spyOn(event, "removeListener").mockImplementation(() => undefined);
  }
  vi.spyOn(fakeBrowser.runtime, "getManifest").mockReturnValue({
    manifest_version: 3,
    name: "Nicentra's Toolkit",
    version: "1.2.3",
  });
});

it("says which version of the toolkit is installed", () => {
  // The tools' blocks ask their background parts, which do not answer here.
  vi.spyOn(promised.runtime, "sendMessage").mockReturnValue(new Promise(() => {}));

  render(<App />);

  expect(screen.getByRole("heading", { name: "Nicentra's Toolkit" })).toBeVisible();
  expect(screen.getByText("Version 1.2.3")).toBeVisible();
});

it("shows the tools' blocks once it is known whether Shoko's is among them, above the others", async () => {
  const shoko = Promise.withResolvers<unknown>();
  vi.spyOn(promised.tabs, "query").mockResolvedValue([
    { id: 7, url: "https://hstream.moe/hentai/neko-to-denchi-3" } as Browser.tabs.Tab,
  ]);
  vi.spyOn(promised.runtime, "sendMessage").mockImplementation((message) =>
    (message as { tool: string }).tool === "shoko-nhanced"
      ? shoko.promise
      : new Promise(() => {}),
  );

  render(<App />);
  const mediaToolkit = screen.getByText("Media Toolkit");
  // Until then nothing of them can be seen, pressed or reached with the keys.
  const blocks = mediaToolkit.closest("[inert]");
  expect(blocks).toHaveClass("opacity-0");

  shoko.resolve({
    site: "hstream.moe",
    told: { is: "not", regular: false, said: false },
    needs: null,
    failed: null,
    asOf: 1,
    isPrivate: false,
  });
  const first = await screen.findByRole("region", { name: "Shoko nHanced" });
  await waitFor(() => expect(blocks).not.toHaveAttribute("inert"));
  expect(blocks).not.toHaveClass("opacity-0");
  expect(
    first.compareDocumentPosition(mediaToolkit) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).not.toBe(0);
});

describe("over a site that Firefox does not let the extension into", () => {
  const over = (url: string) =>
    vi
      .spyOn(promised.tabs, "query")
      .mockResolvedValue([{ id: 7, url } as Browser.tabs.Tab]);

  beforeEach(() => {
    // Shoko nHanced has nothing to say; Media Toolkit's background part is not here.
    vi.spyOn(promised.runtime, "sendMessage").mockImplementation((message) =>
      (message as { tool: string }).tool === "shoko-nhanced"
        ? Promise.resolve(null)
        : new Promise(() => {}),
    );
  });

  it("says so, and asks for the sites of its tool that are missing, from the click", async () => {
    // As an update that brought the tool leaves it: Firefox asked for none of them.
    missing = [
      "https://anidb.net/*",
      "https://hanime.tv/*",
      "https://graphql.anilist.co/*",
      "https://www.pixiv.net/*",
    ];
    over("https://anidb.net/anime/90001");
    const request = vi.spyOn(promised.permissions, "request").mockResolvedValue(true);
    render(<App />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Firefox lets Shoko nHanced into this site only once you click the icon",
    );
    fireEvent.click(screen.getByRole("button", { name: "Allow its sites" }));
    expect(request).toHaveBeenCalledExactlyOnceWith({
      origins: [
        "https://anidb.net/*",
        "https://hanime.tv/*",
        "https://graphql.anilist.co/*",
      ],
    });
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("shows nothing of the popup before it is known whether it says so", async () => {
    missing = ["https://www.pixiv.net/*"];
    const answer = Promise.withResolvers<boolean>();
    vi.spyOn(promised.permissions, "contains").mockReturnValue(answer.promise);
    over("https://www.pixiv.net/artworks/90001");
    render(<App />);
    const blocks = screen.getByText("Media Toolkit").closest("[inert]");
    // Whether Shoko's block is there is known by then, and is not enough.
    await new Promise((done) => setTimeout(done, 20));
    expect(blocks).toHaveAttribute("inert");

    answer.resolve(false);
    expect(await screen.findByRole("alert")).toHaveTextContent("Pixiv nHanced");
    expect(blocks).not.toHaveAttribute("inert");
  });

  it.each([
    ["a page of no tool's", "https://example.com/"],
    ["a tool's site that it is let into", "https://x.com/home"],
    ["one of a tool that lacks another", "https://anilist.co/anime/700001"],
  ])("says nothing of it over %s", async (_, url) => {
    missing = ["https://anidb.net/*"];
    over(url);
    render(<App />);
    await waitFor(() =>
      expect(screen.getByText("Media Toolkit").closest("[inert]")).toBeNull(),
    );
    expect(screen.queryByRole("button", { name: "Allow its sites" })).toBeNull();
  });
});
