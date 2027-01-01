import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { promised } from "../../test/browser";
import { ANSWERS, keepAnswers } from "./answers";
import { ASKED, LIBRARY } from "./library";
import { ShokoNhancedOptions } from "./Options";
import { getShoko, setShoko } from "./settings";

const HOME = "http://localhost:8111";

/** The origins Firefox does not let the extension into. */
let withdrawn: string[];
let asked: string[];

beforeEach(() => {
  withdrawn = [];
  asked = [];
  vi.spyOn(promised.permissions, "contains").mockImplementation(
    async ({ origins = [] }) => !origins.some((origin) => withdrawn.includes(origin)),
  );
  for (const event of [
    fakeBrowser.permissions.onAdded,
    fakeBrowser.permissions.onRemoved,
  ]) {
    vi.spyOn(event, "addListener").mockImplementation(() => undefined);
    vi.spyOn(event, "removeListener").mockImplementation(() => undefined);
  }
  vi.spyOn(promised.runtime, "sendMessage").mockImplementation(async (message) => {
    const { ask } = message as { ask: string };
    asked.push(ask);
    return ask === "askLibrary"
      ? { connected: true, words: "Connected to Shoko 6.0.1: it has 4 series." }
      : null;
  });
});

const group = (name: string) => within(screen.getByRole("group", { name }));

describe("Shoko nHanced's page of the options page", () => {
  it("keeps the address and the key, and has the icons go by them", async () => {
    render(<ShokoNhancedOptions />);
    const address = await screen.findByRole("textbox", { name: "Address" });
    fireEvent.change(address, { target: { value: HOME } });
    fireEvent.blur(address);
    await waitFor(async () => expect((await getShoko()).url).toBe(HOME));
    const key = screen.getByLabelText("API key", { selector: "input" });
    expect(key).toHaveAttribute("type", "password");
    fireEvent.change(key, { target: { value: "a made up key" } });
    fireEvent.blur(key);
    await waitFor(async () =>
      expect(await getShoko()).toEqual({ url: HOME, apiKey: "a made up key" }),
    );
    await waitFor(() => expect(asked).toEqual(["remark", "remark"]));

    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
    expect(
      await screen.findByText("Connected to Shoko 6.0.1: it has 4 series."),
    ).toBeVisible();
  });

  it("refuses an address that is none, under its field", async () => {
    render(<ShokoNhancedOptions />);
    const address = await screen.findByRole("textbox", { name: "Address" });
    fireEvent.change(address, { target: { value: "http://me:secret@localhost:8111" } });
    fireEvent.blur(address);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Leave the user name and the password out of the address.",
    );
    expect((await getShoko()).url).toBe("");
  });

  it("says how many series are known and as of when, and why the last asking failed", async () => {
    await setShoko({ url: HOME });
    await LIBRARY.set({ at: Date.UTC(2027, 0, 1, 9, 5), series: [] });
    await ASKED.set({ at: Date.UTC(2027, 0, 1, 10), failed: "Could not reach Shoko." });
    render(<ShokoNhancedOptions />);
    expect(await screen.findByText("0 series")).toBeVisible();
    expect(screen.getByText(/^As of Jan 1, 2027/)).toBeVisible();
    expect(
      screen.getByText(/^Could not reach Shoko\. Asked Jan 1, 2027/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Ask again now" }));
    await waitFor(() => expect(asked).toContain("askLibrary"));
  });

  it("counts the answers, and forgets them after a question", async () => {
    await keepAnswers({ "hstream/one": { is: 1 }, "hanime/two": { not: [1, 2] } });
    render(<ShokoNhancedOptions />);
    expect(await screen.findByText("2 answers")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Forget them" }));
    const question = within(await screen.findByRole("dialog"));
    expect(question.getByText("Forget your 2 answers?")).toBeVisible();
    expect(Object.keys(await ANSWERS.get())).toHaveLength(2);

    fireEvent.click(question.getByRole("button", { name: "Forget them" }));
    expect(await screen.findByText("0 answers")).toBeVisible();
    expect(await ANSWERS.get()).toEqual({});
    await waitFor(() => expect(asked).toEqual(["remark"]));
    expect(group("Series you answered for").getByRole("button")).toBeDisabled();
  });

  it("says into which sites Firefox does not let it, and asks for those alone", async () => {
    withdrawn = ["https://hanime.tv/*", "https://graphql.anilist.co/*"];
    const request = vi.spyOn(promised.permissions, "request").mockResolvedValue(true);
    render(<ShokoNhancedOptions />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Firefox does not let the extension into hanime.tv and AniList's API",
    );
    fireEvent.click(screen.getByRole("button", { name: "Allow its sites" }));
    expect(request).toHaveBeenCalledWith({ origins: withdrawn });
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("asks for the sites it lacks together with Shoko's address, as the connection is tested", async () => {
    // As after the update that brought the tool, when Firefox asks for no site.
    withdrawn = ["https://anidb.net/*", "https://shoko.example/*"];
    const request = vi.spyOn(promised.permissions, "request").mockResolvedValue(true);
    render(<ShokoNhancedOptions />);
    await screen.findByText(/^Firefox does not let the extension into AniDB/);
    fireEvent.change(screen.getByRole("textbox", { name: "Address" }), {
      target: { value: "https://shoko.example" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
    // From the click itself, and in one question.
    expect(request).toHaveBeenCalledExactlyOnceWith({
      origins: ["https://shoko.example/*", "https://anidb.net/*"],
    });
    expect(await screen.findByText(/^Connected to Shoko/)).toBeVisible();
  });
});
