import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { App } from "./App";

beforeEach(() => {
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
  expect(blocks).not.toHaveAttribute("inert");
  expect(blocks).not.toHaveClass("opacity-0");
  expect(
    first.compareDocumentPosition(mediaToolkit) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).not.toBe(0);
});
