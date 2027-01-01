import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addressOf,
  GALLERIES,
  GALLERY,
  LIST_VIEWS,
  OUTDATED,
  searchPage,
  SINGLE,
  type StandInGallery,
  torrentsPage,
  UPDATED,
  WITHOUT,
} from "../../../test/e-hentai";
import { showPage } from "../../../test/show-page";
import type { TorrentAsk } from "../torrent";
import { installListButtons } from "./list";

/** The gallery's button in the list, by its title. */
const buttonOf = ({ title }: StandInGallery) =>
  screen.getByRole("button", { name: `Send ${title} to Transmission` });

/** What the gallery's row says. */
const saidBy = (gallery: StandInGallery) =>
  buttonOf(gallery).closest("tr, .gl1t")?.querySelector(".nexh-row-status");

/** What the site was asked for, each a gallery's torrents page. */
let asked: string[];

beforeEach(() => {
  asked = [];
  vi.stubGlobal("fetch", (address: string) => {
    asked.push(address);
    const gid = new URL(address).searchParams.get("gid");
    const gallery = GALLERIES.find((one) => String(one.gid) === gid);
    return Promise.resolve(new Response(torrentsPage({ gallery })));
  });
  history.replaceState(null, "", "/");
});

/** A sending that says a step, and ends when the test says. */
function heldSend() {
  const ends: ((words: string) => void)[] = [];
  const send = vi.fn((_ask: TorrentAsk, onStep: (words: string) => void) => {
    onStep("Downloading torrent…");
    return new Promise<string>((resolve) => ends.push(resolve));
  });
  return { send, end: (words: string) => ends.shift()?.(words) };
}

describe.each(LIST_VIEWS)("the list in the view dm_%s", (view) => {
  it("has a button beside each gallery's arrow, none where it has no torrent, and asks for nothing ahead", () => {
    showPage(searchPage({ view }));

    expect(installListButtons(vi.fn())).toBe(true);

    for (const gallery of [GALLERY, UPDATED, OUTDATED, SINGLE]) {
      const arrow = buttonOf(gallery).previousElementSibling;
      expect(arrow).toHaveAttribute(
        "href",
        expect.stringContaining(`gid=${gallery.gid}&`),
      );
      // The site's own stays the site's.
      expect(arrow).toHaveAttribute("onclick", expect.stringContaining("popUp("));
    }
    expect(
      screen.queryByRole("button", { name: /Draw Clouds/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(WITHOUT.title)).toBeInTheDocument();
    expect(asked).toEqual([]);
  });

  it("says in the gallery's row how the sending of its one torrent goes, and what came of it", async () => {
    showPage(searchPage({ view }));
    const { send, end } = heldSend();
    installListButtons(send);

    fireEvent.click(buttonOf(SINGLE));

    expect(saidBy(SINGLE)).toHaveTextContent("Reading the torrents…");
    await vi.waitFor(() =>
      expect(saidBy(SINGLE)).toHaveTextContent(/^Downloading torrent…$/),
    );
    expect(asked).toEqual([
      `${location.origin}/gallerytorrents.php?gid=${SINGLE.gid}&t=${SINGLE.token}`,
    ]);
    expect(send.mock.calls.map(([ask]) => ask)).toEqual([
      {
        url: addressOf(SINGLE.torrents[0]),
        gid: String(SINGLE.gid),
        token: SINGLE.token,
        heading: SINGLE.title,
      },
    ]);
    expect(buttonOf(SINGLE)).toHaveAttribute("aria-disabled", "true");

    end('Added as "the name".');

    await vi.waitFor(() =>
      expect(saidBy(SINGLE)).toHaveTextContent(/^Added as "the name"\.$/),
    );
    expect(buttonOf(SINGLE)).toHaveAttribute("aria-disabled", "false");
    expect(saidBy(GALLERY)).toBeEmptyDOMElement();
  });
});

describe("a gallery of the list", () => {
  const dialog = () => screen.findByRole("dialog");

  it("asks in the pop-up which of several torrents to send, and its row goes on saying how it goes once that is closed", async () => {
    showPage(searchPage());
    const { send, end } = heldSend();
    installListButtons(send);

    fireEvent.click(buttonOf(GALLERY));

    expect(await dialog()).toHaveAccessibleName("2 torrents: which one?");
    expect(send).not.toHaveBeenCalled();
    const [first, second] = GALLERY.torrents;
    const buttonIn = (name: string) =>
      within(screen.getByRole("dialog")).getByRole("button", {
        name: `Send ${name} to Transmission`,
      });
    expect(buttonIn(first.name)).toHaveFocus();
    fireEvent.click(buttonIn(second.name));
    expect(send.mock.calls.map(([ask]) => ask.url)).toEqual([addressOf(second)]);
    expect(buttonIn(second.name).closest("li")).toHaveTextContent(
      "Downloading torrent…",
    );
    expect(buttonIn(first.name).closest("li")).not.toHaveTextContent("Downloading");

    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    end("Added.");

    await vi.waitFor(() => expect(saidBy(GALLERY)).toHaveTextContent(/^Added\.$/));
  });

  it("still says how a torrent goes where the pop-up is opened again meanwhile, and sends it once", async () => {
    showPage(searchPage());
    const { send } = heldSend();
    installListButtons(send);
    const sendIn = async () => {
      fireEvent.click(buttonOf(GALLERY));
      const button = within(await dialog()).getByRole("button", {
        name: `Send ${GALLERY.torrents[0].name} to Transmission`,
      });
      fireEvent.click(button);
      return button;
    };
    await sendIn();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    const again = await sendIn();

    expect(again.closest("li")).toHaveTextContent("Downloading torrent…");
    expect(again).toHaveAttribute("aria-disabled", "true");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("asks in the pop-up where its one newer torrent has an outdated one beside it, and sends none by itself", async () => {
    showPage(searchPage());
    const { send } = heldSend();
    installListButtons(send);

    fireEvent.click(buttonOf(UPDATED));

    const buttons = within(await dialog()).getAllByRole("button", {
      name: /to Transmission$/,
    });
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(
      UPDATED.torrents.map(({ name }) => `Send ${name} to Transmission`),
    );
    expect(send).not.toHaveBeenCalled();
  });

  it("says in the pop-up that it has only outdated torrents, and sends none by itself", async () => {
    showPage(searchPage());
    const { send } = heldSend();
    installListButtons(send);

    fireEvent.click(buttonOf(OUTDATED));

    expect(await dialog()).toHaveAccessibleName("Only outdated torrents");
    expect(
      within(screen.getByRole("list", { name: "Outdated torrents" })).getByText(
        OUTDATED.torrents[0].name,
      ),
    ).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it("says in its row where its torrents could not be read", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("", { status: 503 })));
    showPage(searchPage());
    installListButtons(vi.fn());

    fireEvent.click(buttonOf(GALLERY));

    await vi.waitFor(() =>
      expect(saidBy(GALLERY)).toHaveTextContent(
        "The gallery's torrents could not be read: the site answered with an error (HTTP 503).",
      ),
    );
    expect(saidBy(GALLERY)?.firstElementChild).toHaveClass("error");
    expect(buttonOf(GALLERY)).toHaveAttribute("aria-disabled", "false");
  });
});
