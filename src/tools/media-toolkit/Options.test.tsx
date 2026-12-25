import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { promised } from "../../test/browser";
import type { Outcome } from "./app";
import { MediaToolkitOptions } from "./Options";
import type { Reached, SiteStanding, Unfinished } from "./send";
import * as settings from "./settings";
import { when } from "./words";

const ADDRESS = "http://127.0.0.1:8000";

const onlyfans: SiteStanding = {
  site: "onlyfans.com",
  wanted: true,
  saved: null,
  storage: ["bcTokenSha"],
  missing: [],
  checks: true,
  leave: false,
  stores: null,
};

/** The background part, answering the page as `messages.ts` would. */
function background(
  listed: SiteStanding[] | (() => Promise<SiteStanding[]>),
  checked?: () => Promise<Reached<Outcome<settings.Answer>>>,
) {
  return vi
    .spyOn(promised.runtime, "sendMessage")
    .mockImplementation(async (message) => {
      const { ask } = message as { ask: string };
      if (ask === "status") return { address: ADDRESS, kind: "done", value: null };
      if (ask === "unfinished") return null;
      if (ask === "sites") {
        const value = typeof listed === "function" ? await listed() : listed;
        return { address: ADDRESS, kind: "done", value } satisfies Reached<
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

/** Type into the page's search. */
const filter = (typed: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: "Filter the settings" }), {
    target: { value: typed },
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

it("asks leave to reach an app on another machine from the click itself, then connects", async () => {
  const sendMessage = background([]);
  let answer: (given: boolean) => void = () => undefined;
  const request = vi
    .spyOn(promised.permissions, "request")
    .mockReturnValue(new Promise((resolve) => (answer = resolve)));
  render(<MediaToolkitOptions />);
  const address = await screen.findByLabelText("Address of the app", {
    selector: "input",
  });
  await vi.waitFor(() => expect(address).toHaveValue(ADDRESS));

  fireEvent.change(address, { target: { value: "https://media-toolkit.example/" } });
  fireEvent.change(screen.getByLabelText("Token", { selector: "input" }), {
    target: { value: "the token of the test" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));

  // Firefox asks the owner only for a request made while it handles the click.
  expect(request).toHaveBeenCalledWith({
    origins: ["https://media-toolkit.example/*"],
  });
  expect(sendMessage).not.toHaveBeenCalled();
  answer(true);
  await vi.waitFor(() =>
    expect(sendMessage).toHaveBeenCalledWith({ tool: "media-toolkit", ask: "status" }),
  );
  expect(await settings.address.getValue()).toBe("https://media-toolkit.example");
  expect(await settings.token.getValue()).toBe("the token of the test");
});

it("takes no http:// address of another machine, and asks nothing of it", async () => {
  const sendMessage = background([]);
  const request = vi.spyOn(promised.permissions, "request");
  render(<MediaToolkitOptions />);
  // A label names its field, and the row it heads as well.
  const address = await screen.findByLabelText("Address of the app", {
    selector: "input",
  });
  await vi.waitFor(() => expect(address).toHaveValue(ADDRESS));

  fireEvent.change(address, { target: { value: "http://192.168.1.5:8000" } });
  fireEvent.change(screen.getByLabelText("Token", { selector: "input" }), {
    target: { value: "the token of the test" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));

  expect(await screen.findByRole("status")).toHaveTextContent(
    "has to start with https://",
  );
  expect(request).not.toHaveBeenCalled();
  expect(await settings.address.getValue()).toBe(ADDRESS);
  expect(await settings.token.getValue()).toBe("");
  expect(sendMessage).not.toHaveBeenCalled();
});

it("says under the field why what was typed is no site, and sends nothing", async () => {
  await settings.token.setValue("the token of the test");
  const sendMessage = background([onlyfans]);
  render(<MediaToolkitOptions />);
  const field = await screen.findByRole("textbox", { name: "Another site" });

  fireEvent.change(field, { target: { value: "not a site" } });
  fireEvent.click(screen.getByRole("button", { name: "Send this site" }));

  const reason = await screen.findByRole("alert");
  expect(reason).toHaveTextContent(
    '"not a site" is no site: type a host name, such as example.com.',
  );
  expect(field).toHaveAccessibleDescription(reason.textContent ?? "");
  expect(sendMessage).not.toHaveBeenCalledWith(
    expect.objectContaining({ ask: "send" }),
  );
});

describe("The page's search", () => {
  beforeEach(async () => {
    await settings.token.setValue("the token of the test");
  });

  it("finds a site by its name, in the group it is in", async () => {
    background([
      onlyfans,
      { ...onlyfans, site: "patreon.com" },
      { ...onlyfans, site: "pixiv.net", wanted: false },
    ]);
    render(<MediaToolkitOptions />);
    await screen.findByText("onlyfans.com");

    filter("PATREON");

    expect(screen.getByRole("group", { name: "patreon.com" })).toBeVisible();
    expect(screen.queryByRole("group", { name: "onlyfans.com" })).toBeNull();
    expect(screen.queryByRole("group", { name: "pixiv.net" })).toBeNull();
    expect(screen.getByRole("button", { name: "Send sessions" })).toBeVisible();
    expect(screen.queryByRole("group", { name: "Address of the app" })).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Other sites the app can use" }),
    ).toBeNull();

    filter("pixiv");

    expect(screen.getByRole("group", { name: "pixiv.net" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Send sessions" })).toBeNull();
  });

  it("says that the app does not answer whatever is typed, and that nothing holds it", async () => {
    vi.spyOn(promised.runtime, "sendMessage").mockImplementation(async (message) => {
      const { ask } = message as { ask: string };
      if (ask === "status")
        return { address: ADDRESS, kind: "problem", problem: { kind: "unreachable" } };
      return null;
    });
    render(<MediaToolkitOptions />);
    const status = await screen.findByRole("status");
    await vi.waitFor(() => expect(status).toHaveTextContent("Nothing answers at"));

    filter("patreon");

    expect(status).toBeVisible();
    expect(screen.getByRole("button", { name: "Connect" })).toBeVisible();
    expect(screen.queryByRole("group", { name: "Token" })).toBeNull();
    expect(screen.getByText("Nothing on this page holds “patreon”.")).toBeVisible();
  });
});

describe("Sending by itself", () => {
  const LABEL = "Send a site again when its session changes";
  const AT = Date.UTC(2026, 11, 25, 9);

  beforeEach(async () => {
    await settings.token.setValue("the token of the test");
  });

  it("is off, and is kept and followed by the background script once it is turned on", async () => {
    const sendMessage = background([onlyfans]);
    render(<MediaToolkitOptions />);
    const flag = await screen.findByRole("switch", { name: LABEL });
    expect(flag).not.toBeChecked();

    fireEvent.click(flag);

    expect(flag).toBeChecked();
    await vi.waitFor(() =>
      expect(sendMessage).toHaveBeenCalledWith({
        tool: "media-toolkit",
        ask: "followSwitch",
      }),
    );
    expect(await settings.sendOnChange.getValue()).toBe(true);
  });

  it("says so where the background script does not hear of the switch", async () => {
    const sendMessage = background([onlyfans]);
    render(<MediaToolkitOptions />);
    const flag = await screen.findByRole("switch", { name: LABEL });
    sendMessage.mockRejectedValue(new Error("Could not establish connection."));

    fireEvent.click(flag);

    expect(
      await screen.findByText("The extension's background script did not answer."),
    ).toBeInTheDocument();
  });

  it("says in a site's row that its session changed, and why it still waits, as that changes", async () => {
    background([{ ...onlyfans, leave: true }]);
    await settings.toSend.setValue({
      "onlyfans.com": { since: AT, changes: { first: AT, last: AT }, held: null },
    });
    render(<MediaToolkitOptions />);
    const row = await screen.findByRole("group", { name: "onlyfans.com" });
    expect(row).toHaveTextContent(
      `Its session changed ${when(AT / 1000)}: it is sent by itself about a minute after its last change.`,
    );

    await settings.toSend.setValue({
      "onlyfans.com": {
        since: AT,
        changes: null,
        held: {
          at: AT,
          why: {
            site: "onlyfans.com",
            kind: "noPage",
            missing: ["bcTokenSha"],
            read: true,
            container: "Work",
          },
        },
      },
    });

    await vi.waitFor(() =>
      expect(row).toHaveTextContent(
        `Its session changed ${when(AT / 1000)} and waits to be sent. The open tab of onlyfans.com in the container "Work" has no bcTokenSha, which the app wants with the session: sign in there. It is tried again when it changes, or when you send it.`,
      ),
    );

    await settings.toSend.setValue({});
    await vi.waitFor(() => expect(row).not.toHaveTextContent("Its session changed"));
  });

  it("lists the sites again once one was sent by itself, for when the app got its session", async () => {
    let saved: number | null = null;
    background(async () => [{ ...onlyfans, saved }]);
    render(<MediaToolkitOptions />);
    const row = await screen.findByRole("group", { name: "onlyfans.com" });
    expect(row).toHaveTextContent("No session yet.");

    saved = AT / 1000;
    await settings.lastSent.setValue({ at: AT, results: [], byItself: true });

    await vi.waitFor(() =>
      expect(row).toHaveTextContent(`Last session ${when(AT / 1000)}.`),
    );
  });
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
    // Each site's row is a group named by its site, with its answer and its
    // controls in it.
    const row = screen.getByRole("group", { name: "onlyfans.com" });
    expect(row).toHaveTextContent("Run out.");
    expect(
      within(row).getByRole("button", { name: "Check onlyfans.com" }),
    ).toBeEnabled();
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

  it("lists the sites again after a check the app refused, and the row then says the session is gone, without its answer", async () => {
    await settings.answers.setValue({
      "onlyfans.com": {
        signedIn: true,
        as: "the account of before",
        detail: null,
        at: AT,
      },
    });
    // The app's session of the site was deleted: it refuses the check, and
    // the background script, which lists the sites then, clears the answer.
    let deleted = false;
    const sendMessage = background(
      async () => [deleted ? { ...sent, saved: null } : sent],
      async () => {
        deleted = true;
        await settings.answers.setValue({});
        return {
          address: ADDRESS,
          kind: "done",
          value: { kind: "refused", status: 409, detail: "There is no session." },
        };
      },
    );
    render(<MediaToolkitOptions />);

    fireEvent.click(await screen.findByRole("button", { name: "Check onlyfans.com" }));

    const row = screen.getByRole("group", { name: "onlyfans.com" });
    await vi.waitFor(() => expect(row).toHaveTextContent("No session yet."));
    expect(row).toHaveTextContent("Not checked: There is no session.");
    expect(row).not.toHaveTextContent("the account of before");
    expect(screen.queryByRole("button", { name: "Check onlyfans.com" })).toBeNull();
    expect(
      sendMessage.mock.calls.filter(
        ([message]) => (message as { ask: string }).ask === "sites",
      ),
    ).toHaveLength(2);
  });
});

describe("Which store a site is read from", () => {
  const WORK = "firefox-container-2";
  const DEFAULT = { id: "firefox-default", container: null };
  const work = { id: WORK, container: "Work" };
  const sent: SiteStanding = { ...onlyfans, saved: 1796378400, leave: true };

  beforeEach(async () => {
    await settings.token.setValue("the token of the test");
  });

  it("offers the stores that have the site's cookies, by the containers' names, and keeps the one chosen", async () => {
    // As the background script lists it: read from the store chosen, if any.
    const sendMessage = background(async () => {
      const chosen = (await settings.chosenStores.getValue())["onlyfans.com"];
      const read = chosen === WORK ? work : DEFAULT;
      return [{ ...sent, stores: { having: [DEFAULT, work], read, passedOver: null } }];
    });
    render(<MediaToolkitOptions />);

    const choice = await screen.findByRole("combobox", {
      name: "Read onlyfans.com from",
    });
    expect(choice).toHaveTextContent("No container");
    fireEvent.click(choice);
    const option = await screen.findByRole("option", { name: "Work" });
    fireEvent.pointerDown(option, { pointerType: "mouse" });
    fireEvent.pointerUp(option, { pointerType: "mouse" });
    fireEvent.click(option);

    await vi.waitFor(async () =>
      expect(await settings.chosenStores.getValue()).toEqual({ "onlyfans.com": WORK }),
    );
    expect(
      screen.getByRole("combobox", { name: "Read onlyfans.com from" }),
    ).toHaveTextContent("Work");
    // And the sites are asked for again, as the background script reads them now.
    await vi.waitFor(() =>
      expect(
        sendMessage.mock.calls.filter(
          ([message]) => (message as { ask: string }).ask === "sites",
        ),
      ).toHaveLength(2),
    );
  });

  it.each<[string, SiteStanding["stores"], string[]]>([
    [
      "the container of a site read from one alone",
      { having: [work], read: work, passedOver: null },
      [`Read from the container "Work".`],
    ],
    [
      "a container chosen that is gone",
      {
        having: [DEFAULT],
        read: DEFAULT,
        passedOver: { id: "firefox-container-9", container: null, why: "gone" },
      },
      [
        "Chosen to be read from a container that is gone: read from no container instead.",
      ],
    ],
    [
      "a container chosen that has no cookie of the site any more",
      {
        having: [DEFAULT, work],
        read: DEFAULT,
        passedOver: { id: "firefox-container-1", container: "Personal", why: "empty" },
      },
      [
        `Chosen to be read from the container "Personal", which has no cookie of onlyfans.com any more: read from no container instead.`,
      ],
    ],
  ])("says %s", async (_, stores, said) => {
    background([{ ...sent, stores }]);
    render(<MediaToolkitOptions />);

    for (const words of said) expect(await screen.findByText(words)).toBeVisible();
  });

  it("says nothing of stores for a site read from the default store alone", async () => {
    background([
      { ...sent, stores: { having: [DEFAULT], read: DEFAULT, passedOver: null } },
    ]);
    render(<MediaToolkitOptions />);

    await screen.findByText("onlyfans.com");
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByText(/container/)).toBeNull();
  });
});

describe("What the session the app keeps of a site lacks of its page", () => {
  const SAVED = 1796378400;
  /** As the app lists a session the extension sent without the page's value. */
  const sent: SiteStanding = {
    ...onlyfans,
    saved: SAVED,
    missing: ["bcTokenSha"],
    leave: true,
  };
  const COULD_NOT =
    'The page of onlyfans.com in the container "Work" could not be read for bcTokenSha, as it did not load in time: open onlyfans.com in a tab of the container "Work" and send again.';
  const LACKS =
    "The session the app keeps of onlyfans.com came without bcTokenSha of its page: open onlyfans.com in a tab, sign in there, then send again.";
  const why: settings.Missed = {
    missing: ["bcTokenSha"],
    page: "slow",
    container: "Work",
    saved: SAVED,
  };

  beforeEach(async () => {
    await settings.token.setValue("the token of the test");
  });

  it("is said in the words of the site's last sending, where that kept why of the same session and values, whenever the page opens", async () => {
    await settings.missed.setValue({ "onlyfans.com": why });
    background([sent, { ...sent, site: "patreon.com", missing: [] }]);

    render(<MediaToolkitOptions />);

    const row = (await screen.findByText(COULD_NOT)).closest("li");
    expect(row).toHaveTextContent("onlyfans.com");
    // Once, and not again by the app's names.
    expect(screen.getAllByText(/bcTokenSha/)).toHaveLength(1);
  });

  it.each<[string, settings.Missed | undefined]>([
    ["where nothing of the site's sending was kept", undefined],
    ["where what was kept is of another session", { ...why, saved: SAVED - 60 }],
    ["where what was kept names other values", { ...why, missing: ["anotherValue"] }],
  ])("is said by the app's names %s", async (_, kept) => {
    if (kept) await settings.missed.setValue({ "onlyfans.com": kept });
    background([sent]);

    render(<MediaToolkitOptions />);

    const said = await screen.findByText(LACKS);
    expect(said.closest("li")).toHaveTextContent("onlyfans.com");
    expect(screen.queryByText(/could not be read/)).toBeNull();
  });

  it("is said of every value the app names", async () => {
    background([
      {
        ...sent,
        storage: ["bcTokenSha", "otherValue"],
        missing: ["bcTokenSha", "otherValue"],
      },
    ]);

    render(<MediaToolkitOptions />);

    expect(
      await screen.findByText(
        "The session the app keeps of onlyfans.com came without bcTokenSha and otherValue of its page: open onlyfans.com in a tab, sign in there, then send again.",
      ),
    ).toBeVisible();
  });

  it("is not said where the app lists nothing missing, whatever the last sending kept", async () => {
    await settings.missed.setValue({ "onlyfans.com": why });
    background([{ ...sent, missing: [] }]);

    render(<MediaToolkitOptions />);

    await screen.findByText("onlyfans.com");
    expect(screen.queryByText(/bcTokenSha/)).toBeNull();
  });

  it("follows the app's list, which is asked again after a sending", async () => {
    let sending = false;
    const sendMessage = background(async () => [
      { ...sent, missing: sending ? [] : ["bcTokenSha"] },
    ]);
    render(<MediaToolkitOptions />);
    await screen.findByText(LACKS);

    // The site sent again, this time from a page that had the value.
    sending = true;
    fireEvent.click(screen.getByRole("button", { name: "Send onlyfans.com" }));

    await vi.waitFor(() => expect(screen.queryByText(LACKS)).toBeNull());
    expect(sendMessage).toHaveBeenCalledWith({
      tool: "media-toolkit",
      ask: "send",
      sites: ["onlyfans.com"],
    });
    expect(
      sendMessage.mock.calls.filter(
        ([message]) => (message as { ask: string }).ask === "sites",
      ),
    ).toHaveLength(2);
  });

  describe("where the app does not say it, as one older than the field", () => {
    const older: SiteStanding = { ...sent, missing: null };

    it("is said by what the site's last sending kept, of the session it is about", async () => {
      await settings.missed.setValue({ "onlyfans.com": why });
      background([older, { ...older, site: "patreon.com" }]);

      render(<MediaToolkitOptions />);

      const row = (await screen.findByText(COULD_NOT)).closest("li");
      expect(row).toHaveTextContent("onlyfans.com");
      expect(screen.getAllByText(/could not be read/)).toHaveLength(1);
    });

    it("is not said of a session the app got from elsewhere since, or of none", async () => {
      background([
        { ...older, saved: SAVED + 60 },
        { ...older, site: "patreon.com", saved: null },
        { ...older, site: "fansly.com" },
      ]);
      const missed: settings.Missed = {
        missing: ["bcTokenSha"],
        page: "read",
        container: null,
        saved: SAVED,
      };
      await settings.missed.setValue({
        "onlyfans.com": missed,
        "patreon.com": missed,
        "fansly.com": missed,
      });

      render(<MediaToolkitOptions />);

      // The one site whose session is still the one it is about.
      await screen.findByText(
        "The page of fansly.com has no bcTokenSha: sign in there, then send again.",
      );
      expect(screen.getAllByText(/bcTokenSha/)).toHaveLength(1);
    });

    it("goes from the row once a sending of the site misses nothing", async () => {
      await settings.missed.setValue({ "onlyfans.com": why });
      background([older]);
      render(<MediaToolkitOptions />);
      await screen.findByText(COULD_NOT);

      // As the background script keeps it after such a sending.
      await settings.missed.setValue({});

      await vi.waitFor(() => expect(screen.queryByText(COULD_NOT)).toBeNull());
    });
  });
});

it("says of a sending that did not finish which of its sites the app took", async () => {
  await settings.token.setValue("the token of the test");
  const AT = Date.UTC(2026, 11, 21, 9, 30);
  vi.spyOn(promised.runtime, "sendMessage").mockImplementation(async (message) => {
    const { ask } = message as { ask: string };
    if (ask === "unfinished")
      return {
        at: AT,
        sites: ["onlyfans.com", "patreon.com"],
        taken: ["onlyfans.com"],
      } satisfies Unfinished;
    if (ask === "status") return { address: ADDRESS, kind: "done", value: null };
    return { address: ADDRESS, kind: "done", value: [onlyfans] };
  });

  render(<MediaToolkitOptions />);

  expect(
    await screen.findByText(
      `The last sending did not finish: it began ${when(AT / 1000)}, with onlyfans.com and patreon.com. The app took onlyfans.com, and not patreon.com.`,
    ),
  ).toBeVisible();
});
