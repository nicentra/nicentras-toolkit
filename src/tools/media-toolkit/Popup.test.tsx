import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { promised } from "../../test/browser";
import { MediaToolkitPopup } from "./Popup";
import * as settings from "./settings";

it("says how the tool stands and when it last sent", async () => {
  vi.spyOn(promised.runtime, "sendMessage").mockImplementation(async (message) =>
    (message as { ask: string }).ask === "unfinished"
      ? null
      : {
          address: "http://127.0.0.1:8000",
          kind: "problem",
          problem: { kind: "unreachable" },
        },
  );
  await settings.lastSent.setValue({
    at: Date.UTC(2026, 11, 4, 9, 30),
    results: [
      {
        site: "onlyfans.com",
        kind: "sent",
        cookies: 8,
        missing: [],
        page: "read",
        saved: 1796378400,
        container: null,
        check: null,
      },
      { site: "patreon.com", kind: "noLeave" },
    ],
  });

  render(<MediaToolkitPopup />);

  expect(await screen.findByRole("status")).toHaveTextContent(
    "Nothing answers at http://127.0.0.1:8000. Is Media Toolkit running there?",
  );
  expect(await screen.findByText(/^Last sent .*: 1 of 2 sites sent\.$/)).toBeVisible();
});
