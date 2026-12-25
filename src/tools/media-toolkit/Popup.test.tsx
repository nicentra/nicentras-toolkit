import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { promised } from "../../test/browser";
import { MediaToolkitPopup } from "./Popup";
import * as settings from "./settings";

/** The background part, answering the popup as `messages.ts` would. */
function background() {
  return vi.spyOn(promised.runtime, "sendMessage").mockImplementation(async (message) =>
    (message as { ask: string }).ask === "unfinished"
      ? null
      : {
          address: "http://127.0.0.1:8000",
          kind: "problem",
          problem: { kind: "unreachable" },
        },
  );
}

it("says how the tool stands and when it last sent", async () => {
  background();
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

it("says the last sending as one by itself where it was, and which sites went", async () => {
  background();
  await settings.lastSent.setValue({
    at: Date.UTC(2026, 11, 4, 9, 30),
    byItself: true,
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
    ],
  });

  render(<MediaToolkitPopup />);

  expect(
    await screen.findByText(/^Last sent by itself .*: onlyfans\.com\.$/),
  ).toBeVisible();
});

describe("The kept answers", () => {
  const AT = Date.UTC(2026, 11, 4, 9, 30);

  function answer(signedIn: boolean | null): settings.Answer {
    return {
      signedIn,
      as: signedIn ? "the account of the test" : null,
      detail: signedIn === false ? "The session has run out." : null,
      at: AT,
    };
  }

  it("says which sites were not signed in and which could not tell, from what is kept alone", async () => {
    const sendMessage = background();
    await settings.answers.setValue({
      "patreon.com": answer(null),
      "onlyfans.com": answer(false),
      "x.com": answer(true),
      "fansly.com": answer(false),
    });

    render(<MediaToolkitPopup />);

    expect(
      await screen.findByText(
        "Not signed in with the app's session, when last checked: fansly.com and onlyfans.com.",
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        "Could not tell who is signed in with the app's session, when last checked: patreon.com.",
      ),
    ).toBeVisible();
    // A site that is signed in is no news beside those that are not.
    expect(screen.queryByText(/x\.com/)).toBeNull();
    // Nothing is checked for it: the popup asks how the tool stands, and
    // whether a sending did not finish.
    await screen.findByRole("status");
    const asked = sendMessage.mock.calls.map(([message]) => message);
    expect(asked).toEqual(
      expect.arrayContaining([
        { tool: "media-toolkit", ask: "status" },
        { tool: "media-toolkit", ask: "unfinished" },
      ]),
    );
    expect(asked).toHaveLength(2);
  });

  it("says in one line where every site was signed in, and nothing where no answer is kept", async () => {
    background();
    await settings.answers.setValue({
      "onlyfans.com": answer(true),
      "patreon.com": answer(true),
    });

    render(<MediaToolkitPopup />);

    expect(
      await screen.findByText(
        "Signed in with the app's session, when last checked: onlyfans.com and patreon.com.",
      ),
    ).toBeVisible();

    // A check made on the options page while the popup is open shows as it
    // is kept, and the line of those signed in gives way to it.
    await settings.answers.setValue({
      "onlyfans.com": answer(true),
      "patreon.com": answer(false),
    });
    expect(
      await screen.findByText(
        "Not signed in with the app's session, when last checked: patreon.com.",
      ),
    ).toBeVisible();
    expect(screen.queryByText(/^Signed in with/)).toBeNull();

    // A sending that checked nothing takes the answers away.
    await settings.answers.setValue({});
    await vi.waitFor(() => expect(screen.queryByText(/when last checked/)).toBeNull());
  });
});
