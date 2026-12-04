import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { promised } from "../../test/browser";
import { MediaToolkitOptions } from "./Options";
import type { Reached, SiteStanding } from "./send";
import * as settings from "./settings";

const ADDRESS = "http://127.0.0.1:8000";

const onlyfans: SiteStanding = {
  site: "onlyfans.com",
  wanted: true,
  saved: null,
  storage: ["bcTokenSha"],
  checks: true,
  leave: false,
};

/** The background part, answering the page as `messages.ts` would. */
function background(listed: SiteStanding[]) {
  return vi
    .spyOn(promised.runtime, "sendMessage")
    .mockImplementation(async (message) => {
      const { ask } = message as { ask: string };
      if (ask === "status") return { address: ADDRESS, kind: "done", value: null };
      if (ask === "unfinished") return null;
      if (ask === "sites") {
        return { address: ADDRESS, kind: "done", value: listed } satisfies Reached<
          SiteStanding[]
        >;
      }
      return { address: ADDRESS, kind: "done", value: [] };
    });
}

beforeEach(async () => {
  await settings.address.setValue(ADDRESS);
});

it("asks leave to read a wanted site from the click itself, before anything is awaited", async () => {
  await settings.token.setValue("the token of the test");
  const sendMessage = background([onlyfans]);
  const request = vi.spyOn(promised.permissions, "request").mockResolvedValue(true);
  render(<MediaToolkitOptions />);
  await screen.findByText("onlyfans.com");

  fireEvent.click(screen.getByRole("button", { name: "Send sessions" }));

  // Firefox asks the owner only for a request made while it handles the click.
  expect(request).toHaveBeenCalledWith({ origins: ["*://*.onlyfans.com/*"] });
  await vi.waitFor(() =>
    expect(sendMessage).toHaveBeenCalledWith({ tool: "media-toolkit", ask: "send" }),
  );
});

it("takes no address that is not on this machine, and asks nothing of it", async () => {
  const sendMessage = background([]);
  render(<MediaToolkitOptions />);
  const address = await screen.findByLabelText("Address of the app");
  await vi.waitFor(() => expect(address).toHaveValue(ADDRESS));

  fireEvent.change(address, { target: { value: "http://192.168.1.5:8000" } });
  fireEvent.change(screen.getByLabelText("Token"), {
    target: { value: "the token of the test" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));

  expect(await screen.findByRole("status")).toHaveTextContent(
    "Only an address on this machine is taken",
  );
  expect(await settings.address.getValue()).toBe(ADDRESS);
  expect(await settings.token.getValue()).toBe("");
  expect(sendMessage).not.toHaveBeenCalled();
});
