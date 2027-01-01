import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { ToolSection } from "@/ui/tool-section";
import { promised } from "../../test/browser";
import { archiveId } from "../../test/lanraragi";
import { ASKED, keepLanraragi, LIBRARY } from "./library";
import { LibrarySettings } from "./LibrarySettings";
import { getLanraragi } from "./settings";
import { EH_NHANCED } from "./tool";

const HOME = "http://library.example:3000";
/** A made-up key, which nothing may show. */
const KEY = "a made up key";

const KNOWN = {
  at: new Date(2027, 0, 1, 9, 5).getTime(),
  total: 1412,
  told: 1405,
  archives: [{ gid: "1234567", token: "0a1b2c3d4e", id: archiveId(1) }],
};

const field = (name: string) =>
  screen.getByLabelText<HTMLInputElement>(name, { selector: "input" });

function typeInto(name: string, value: string) {
  fireEvent.change(field(name), { target: { value } });
  fireEvent.blur(field(name));
}

const button = (name: string) => screen.getByRole("button", { name });

/** Firefox's leave: this machine, and `others`. */
function leave(...others: string[]) {
  vi.spyOn(promised.permissions, "contains").mockImplementation(async ({ origins }) =>
    (origins ?? []).every((origin) =>
      ["http://localhost/*", ...others].includes(origin),
    ),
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
  render(
    <ToolSection tool={EH_NHANCED} ready>
      <LibrarySettings say={vi.fn()} />
    </ToolSection>,
  );
  await vi.waitFor(() => expect(field("Address")).toBeInTheDocument());
}

beforeEach(() => leave("http://library.example/*"));

describe("LANraragi's settings", () => {
  it("say before anything is set what is sent where, and ask nothing", async () => {
    await shown();

    expect(
      screen.getByText(/are sent to E-Hentai's API, without your account\./),
    ).toBeInTheDocument();
    expect(field("Address")).toHaveValue("");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(button("Ask again now")).toBeDisabled();
  });

  it("show the key in a password field, never as text", async () => {
    await keepLanraragi({ url: HOME, apiKey: KEY });
    await shown();

    expect(field("API key")).toHaveValue(KEY);
    expect(field("API key")).toHaveAttribute("type", "password");
    expect(field("API key")).toHaveAttribute("autocomplete", "new-password");
    expect(document.body).not.toHaveTextContent(KEY);
  });

  it("are kept on leaving their fields, an address that is none refused", async () => {
    await shown();

    typeInto("Address", "library.example");
    expect(screen.getByRole("alert")).toHaveTextContent(/is no address/);
    typeInto("Address", ` ${HOME} `);
    typeInto("API key", ` ${KEY} `);

    await vi.waitFor(async () =>
      expect(await getLanraragi()).toEqual({ url: HOME, apiKey: KEY }),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("forget the library once the address is emptied", async () => {
    await keepLanraragi({ url: HOME });
    await LIBRARY.set(KNOWN);
    await ASKED.set({ at: KNOWN.at, failed: null });
    await shown();
    await screen.findByText("1,405 of 1,412 archives");

    typeInto("Address", "");

    await vi.waitFor(() => expect(screen.queryByText(/archives$/)).toBeNull());
    expect(await LIBRARY.get()).toBeNull();
    expect(await ASKED.get()).toBeNull();
  });
});

describe("the test of the connection", () => {
  const answering = (answer: { connected: boolean; words: string }) =>
    vi.spyOn(promised.runtime, "sendMessage").mockResolvedValue(answer);

  it("asks for the leave from the click, keeps the fields, and says what came of it", async () => {
    leave();
    const request = vi.spyOn(promised.permissions, "request").mockResolvedValue(true);
    const ask = answering({ connected: true, words: "Connected to LANraragi: yes." });
    await shown();
    fireEvent.change(field("Address"), { target: { value: HOME } });
    fireEvent.change(field("API key"), { target: { value: KEY } });

    fireEvent.click(button("Test connection"));

    expect(request).toHaveBeenCalledWith({ origins: ["http://library.example/*"] });
    expect(await screen.findByText("Connected to LANraragi: yes.")).toBeInTheDocument();
    expect(ask).toHaveBeenCalledExactlyOnceWith({
      tool: "eh-nhanced",
      ask: "askLibrary",
    });
    expect(await getLanraragi()).toEqual({ url: HOME, apiKey: KEY });
  });

  it("asks for an address where there is none", async () => {
    const ask = answering({ connected: true, words: "" });
    await shown();

    fireEvent.click(button("Test connection"));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Give LANraragi's address first.",
    );
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("the library", () => {
  const row = () => screen.getByRole("group", { name: "Your library" });

  it("says how much it knows and since when, as it changes", async () => {
    await keepLanraragi({ url: HOME });
    await shown();
    expect(row()).toHaveTextContent("Not known yet.");

    await LIBRARY.set(KNOWN);

    expect(
      await within(row()).findByText("1,405 of 1,412 archives"),
    ).toBeInTheDocument();
    expect(row()).toHaveTextContent(/As of Jan 1, 2027, 9:05\sAM\./);
  });

  it("is asked for again by a click", async () => {
    await keepLanraragi({ url: HOME });
    const ask = vi
      .spyOn(promised.runtime, "sendMessage")
      .mockResolvedValue({ connected: true, words: "Connected." });
    await shown();

    await vi.waitFor(() => expect(button("Ask again now")).toBeEnabled());
    fireEvent.click(button("Ask again now"));

    expect(await screen.findByText("Connected.")).toBeInTheDocument();
    expect(ask).toHaveBeenCalledOnce();
  });

  it("says where it did not answer a page of the site, and when", async () => {
    await keepLanraragi({ url: HOME });
    await ASKED.set({ at: KNOWN.at, failed: "Could not reach LANraragi." });
    await shown();

    expect(
      await screen.findByText(
        /^Could not reach LANraragi\. Asked Jan 1, 2027, 9:05\sAM\.$/,
      ),
    ).toBeInTheDocument();
  });

  it("says where Firefox gives no leave for the address, and asks for it", async () => {
    leave();
    const request = vi.spyOn(promised.permissions, "request").mockResolvedValue(true);
    await keepLanraragi({ url: HOME });
    await shown();

    fireEvent.click(await screen.findByRole("button", { name: "Allow it" }));

    expect(request).toHaveBeenCalledWith({ origins: ["http://library.example/*"] });
  });
});
