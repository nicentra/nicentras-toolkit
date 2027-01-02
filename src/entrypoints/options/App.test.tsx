import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import * as mediaToolkit from "../../tools/media-toolkit/settings";
import { App } from "./App";

/** The page, opened at `hash`. */
function openAt(hash: string) {
  history.replaceState(null, "", `/options.html${hash}`);
  render(<App />);
}

const groupsOf = (tool: string) =>
  within(screen.getByRole("list", { name: `Groups of ${tool}` }))
    .getAllByRole("link")
    .map((link) => link.textContent);

let asked: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  // Media Toolkit is connected: its page asks its background part as it is drawn.
  await mediaToolkit.address.setValue("http://127.0.0.1:8000");
  await mediaToolkit.token.setValue("the token of the test");
  vi.spyOn(fakeBrowser.runtime, "getManifest").mockReturnValue({
    manifest_version: 3,
    name: "Nicentra's Toolkit",
    version: "1.2.3",
  });
  // The tools' background parts, which do not answer here.
  asked = vi
    .spyOn(promised.runtime, "sendMessage")
    .mockReturnValue(new Promise(() => {}));
  // Firefox lets the extension into every site, as it does at install.
  vi.spyOn(promised.permissions, "contains").mockResolvedValue(true);
  for (const event of [
    fakeBrowser.permissions.onAdded,
    fakeBrowser.permissions.onRemoved,
  ]) {
    vi.spyOn(event, "addListener").mockImplementation(() => undefined);
    vi.spyOn(event, "removeListener").mockImplementation(() => undefined);
  }
});

it("draws only the tool shown: Media Toolkit asks nothing on another's page", async () => {
  openAt("#danbooru-nhanced");

  await screen.findByRole("list", { name: "The filter bar's controls" });
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
    "Danbooru nHanced",
  );
  expect(screen.queryByRole("textbox", { name: "Address" })).not.toBeInTheDocument();
  expect(asked).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("link", { name: "Media Toolkit" }));

  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Media Toolkit");
  await waitFor(() => expect(asked).toHaveBeenCalled());
  expect(
    screen.queryByRole("list", { name: "The filter bar's controls" }),
  ).not.toBeInTheDocument();
});

it("lists Danbooru nHanced's groups under it", async () => {
  openAt("#danbooru-nhanced");

  await screen.findByRole("list", { name: "The filter bar's controls" });
  expect(groupsOf("Danbooru nHanced")).toEqual([
    "Filter bar",
    "Sidebar",
    "Preview",
    "Videos",
    "Saved searches",
    "From the user script",
  ]);
});

it("lists EH nHanced's lists by their names, not by their counts", async () => {
  openAt("#eh-nhanced");

  await screen.findByRole("switch", {
    name: "Sort tags by how often you searched them",
  });
  expect(groupsOf("EH nHanced")).toEqual([
    "Search",
    "Lists",
    "Artists",
    "Content",
    "Formats",
    "Languages",
    "Sending torrents",
    "LANraragi",
    "From the user script",
  ]);
});

it("lists Pixiv nHanced's groups under it, and opens it at its address", async () => {
  openAt("#pixiv-nhanced");

  await screen.findByRole("combobox", { name: "Link's address" });
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Pixiv nHanced");
  expect(groupsOf("Pixiv nHanced")).toEqual([
    "Preview",
    "Where you left off",
    "Share button",
  ]);
});

it("lists Shoko nHanced last, and opens it at its address", async () => {
  openAt("#shoko-nhanced");

  await screen.findByRole("textbox", { name: "Address" });
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Shoko nHanced");
  expect(groupsOf("Shoko nHanced")).toEqual(["Shoko", "Your library", "Your answers"]);
  const tools = [
    "Media Toolkit",
    "Danbooru nHanced",
    "EH nHanced",
    "Twitter nHanced",
    "Pixiv nHanced",
  ];
  const links = screen.getAllByRole("link").map((link) => link.textContent);
  expect(
    links.filter((name) => [...tools, "Shoko nHanced"].includes(name ?? "")),
  ).toEqual([...tools, "Shoko nHanced"]);
});
