import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { App } from "./App";

it("says which version of the toolkit is installed", () => {
  vi.spyOn(fakeBrowser.runtime, "getManifest").mockReturnValue({
    manifest_version: 3,
    name: "Nicentra's Toolkit",
    version: "1.2.3",
  });
  // The tools' blocks ask their background parts, which do not answer here.
  vi.spyOn(promised.runtime, "sendMessage").mockReturnValue(new Promise(() => {}));

  render(<App />);

  expect(screen.getByRole("heading", { name: "Nicentra's Toolkit" })).toBeVisible();
  expect(screen.getByText("Version 1.2.3")).toBeVisible();
});
