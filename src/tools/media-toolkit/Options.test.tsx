import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { promised } from "../../test/browser";
import type { Outcome } from "./app";
import { MediaToolkitOptions } from "./Options";
import type { Reached, SiteStanding } from "./send";
import * as settings from "./settings";
import { when } from "./words";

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
function background(
  listed: SiteStanding[],
  checked?: () => Promise<Reached<Outcome<settings.Answer>>>,
) {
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
      if (ask === "check" && checked) return await checked();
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

describe("Check", () => {
  const AT = Date.UTC(2026, 11, 4, 9, 30);
  const sent: SiteStanding = { ...onlyfans, saved: 1796378400, leave: true };

  beforeEach(async () => {
    await settings.token.setValue("the token of the test");
  });

  it("shows each site's kept answer when the page opens, and offers Check only where the app can ask and has a session", async () => {
    await settings.answers.setValue({
      "onlyfans.com": { signedIn: false, as: null, detail: "Run out.", at: AT },
    });
    background([
      sent,
      { ...sent, site: "patreon.com", checks: false },
      { ...sent, site: "fansly.com", saved: null },
    ]);

    render(<MediaToolkitOptions />);

    expect(
      await screen.findByText(`Not signed in, asked ${when(AT / 1000)}: Run out.`),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Check onlyfans.com" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Check patreon.com" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Check fansly.com" })).toBeNull();
  });

  it("says that it asks while it does, then the answer", async () => {
    let answer = (_: Reached<Outcome<settings.Answer>>) => {};
    const sendMessage = background(
      [sent],
      () => new Promise((resolve) => (answer = resolve)),
    );
    render(<MediaToolkitOptions />);

    fireEvent.click(await screen.findByRole("button", { name: "Check onlyfans.com" }));

    expect(
      await screen.findByText("Asking onlyfans.com who is signed in…"),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Check onlyfans.com" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Send onlyfans.com" })).toBeDisabled();
    expect(sendMessage).toHaveBeenCalledWith({
      tool: "media-toolkit",
      ask: "check",
      site: "onlyfans.com",
    });

    answer({
      address: ADDRESS,
      kind: "done",
      value: {
        kind: "ok",
        value: { signedIn: true, as: "the account of the test", detail: null, at: AT },
      },
    });

    expect(
      await screen.findByText(
        `Signed in as the account of the test, asked ${when(AT / 1000)}.`,
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Check onlyfans.com" })).toBeEnabled();
  });

  it.each<[string, Reached<Outcome<settings.Answer>>, string]>([
    [
      "the app refused",
      {
        address: ADDRESS,
        kind: "done",
        value: { kind: "refused", status: 409, detail: "There is no session." },
      },
      "Not checked: There is no session.",
    ],
    [
      "the app did not take the token",
      {
        address: ADDRESS,
        kind: "problem",
        problem: { kind: "token", detail: "That is not the token of this app." },
      },
      "The app did not take the token: That is not the token of this app.",
    ],
  ])(
    "says why nothing was checked where %s, beside the answer there was",
    async (_, reached, said) => {
      await settings.answers.setValue({
        "onlyfans.com": {
          signedIn: true,
          as: "the account of before",
          detail: null,
          at: AT,
        },
      });
      background([sent], async () => reached);
      render(<MediaToolkitOptions />);

      fireEvent.click(
        await screen.findByRole("button", { name: "Check onlyfans.com" }),
      );

      expect(await screen.findByText(said)).toBeVisible();
      expect(
        screen.getByText(
          `Signed in as the account of before, asked ${when(AT / 1000)}.`,
        ),
      ).toBeVisible();
    },
  );
});
