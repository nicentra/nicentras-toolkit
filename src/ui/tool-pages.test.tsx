import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Bird, Cat } from "lucide-react";
import { useEffect, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { heldIntersectionObserver } from "../test/observers";
import { ToolGroup } from "./tool-group";
import { type ToolPage, ToolPages } from "./tool-pages";
import { type Tool, ToolSection } from "./tool-section";

const BIRDS: Tool = { id: "birds", icon: Bird, title: "Birds", blurb: "Of birds." };
const CATS: Tool = { id: "cats", icon: Cat, title: "Cats", blurb: "Of cats." };

/** Each time a tool's section was drawn anew, by the tool's id. */
const drawn = vi.fn<(tool: string) => void>();

function BirdsSection() {
  useEffect(() => drawn("birds"), []);
  const [hedge, setHedge] = useState(true);
  return (
    <ToolSection tool={BIRDS}>
      <ToolGroup id="feeding">
        <p>Feed them in winter.</p>
        <button type="button" onClick={() => setHedge(!hedge)}>
          {hedge ? "Cut the hedge" : "Plant the hedge"}
        </button>
      </ToolGroup>
      <ToolGroup id="songs" title="Songs">
        <p>Robins sing at dawn.</p>
      </ToolGroup>
      <ToolGroup id="nests" title="Nests (3)" label="Nests">
        <p>Three nests in the hedge.</p>
        {!hedge && <p role="alert">The nests have nowhere to go.</p>}
      </ToolGroup>
    </ToolSection>
  );
}

function CatsSection() {
  useEffect(() => drawn("cats"), []);
  return (
    <ToolSection tool={CATS}>
      <ToolGroup id="naps" title="Naps">
        <p>On the windowsill.</p>
      </ToolGroup>
    </ToolSection>
  );
}

const PAGES: ToolPage[] = [
  { tool: BIRDS, Section: BirdsSection },
  { tool: CATS, Section: CatsSection },
];

/** The options page, opened at `hash`, once it has drawn the tool's page. */
async function openAt(hash: string) {
  history.replaceState(null, "", `/options.html${hash}`);
  render(<ToolPages pages={PAGES} />);
  await screen.findByRole("region");
}

const tools = () => screen.getByRole("navigation", { name: "Tools" });
const toolLink = (name: string) => within(tools()).getByRole("link", { name });
const shownTool = () => screen.getByRole("heading", { level: 2 }).textContent;
const groupsOf = (tool: string) =>
  screen.queryByRole("list", { name: `Groups of ${tool}` });
const groupLink = (name: string) =>
  within(groupsOf("Birds") ?? document.body).getByRole("link", { name });
const groupElement = (id: string) => document.getElementById(id) as HTMLElement;

beforeEach(() => {
  vi.spyOn(fakeBrowser.runtime, "getManifest").mockReturnValue({
    manifest_version: 3,
    name: "Nicentra's Toolkit",
    version: "1.2.3",
  });
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  heldIntersectionObserver();
});

describe("the address", () => {
  it("opens the tool it names", async () => {
    await openAt("#cats");

    expect(shownTool()).toBe("Cats");
    expect(toolLink("Cats")).toHaveAttribute("aria-current", "page");
    expect(toolLink("Birds")).not.toHaveAttribute("aria-current");
  });

  it("opens the first tool where it names none", async () => {
    await openAt("");

    expect(shownTool()).toBe("Birds");
    expect(toolLink("Birds")).toHaveAttribute("aria-current", "page");
  });

  it("opens the first tool where it names one there is not", async () => {
    await openAt("#dogs");

    expect(shownTool()).toBe("Birds");
  });

  it("is followed on the open page as it changes", async () => {
    await openAt("#birds");
    drawn.mockClear();

    location.hash = "#cats";

    await waitFor(() => expect(shownTool()).toBe("Cats"));
    expect(toolLink("Cats")).toHaveAttribute("aria-current", "page");
    expect(drawn.mock.calls).toEqual([["cats"]]);
  });

  it("opens a tool at the group it names", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        return new DOMRect(0, this.id === "birds/nests" ? 640 : 0, 100, 100);
      },
    );

    await openAt("#birds/nests");

    expect(shownTool()).toBe("Birds");
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 640, behavior: "auto" });
  });
});

describe("the sidebar", () => {
  it("lists every tool, by its name", async () => {
    await openAt("");

    expect(
      within(tools())
        .getAllByRole("link")
        .filter((link) => link.parentElement?.closest("ul[aria-label]") === null)
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Birds", "#birds"],
      ["Cats", "#cats"],
    ]);
  });

  it("shows the tool chosen, in place of the address, and draws that one alone", async () => {
    await openAt("#birds");
    const before = history.length;
    drawn.mockClear();

    fireEvent.click(toolLink("Cats"));

    expect(shownTool()).toBe("Cats");
    expect(screen.queryByText("Robins sing at dawn.")).not.toBeInTheDocument();
    expect(location.hash).toBe("#cats");
    expect(history.length).toBe(before);
    expect(toolLink("Cats")).toHaveAttribute("aria-current", "page");
    expect(toolLink("Birds")).not.toHaveAttribute("aria-current");
    expect(drawn.mock.calls).toEqual([["cats"]]);
  });

  it("leaves a click with a key held to the browser", async () => {
    await openAt("#birds");

    const followed = fireEvent.click(toolLink("Cats"), { ctrlKey: true });

    expect(followed).toBe(true);
    expect(shownTool()).toBe("Birds");
  });

  it("lists the groups of the tool shown that have a heading, in the page's order", async () => {
    await openAt("#birds");

    expect(
      within(groupsOf("Birds") as HTMLElement)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Songs", "#birds/songs"],
      ["Nests", "#birds/nests"],
    ]);
    expect(groupsOf("Cats")).not.toBeInTheDocument();
  });

  it("lists the groups of the tool shown once another is chosen", async () => {
    await openAt("#birds");

    fireEvent.click(toolLink("Cats"));

    expect(groupsOf("Birds")).not.toBeInTheDocument();
    expect(
      within(groupsOf("Cats") as HTMLElement)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Naps"]);
  });

  it("marks the group on screen, the first until one is", async () => {
    const observer = heldIntersectionObserver();
    await openAt("#birds");

    expect(groupLink("Songs")).toHaveAttribute("aria-current", "location");
    expect(groupLink("Nests")).not.toHaveAttribute("aria-current");

    observer.show(groupElement("birds/nests"));

    expect(groupLink("Nests")).toHaveAttribute("aria-current", "location");
    expect(groupLink("Songs")).not.toHaveAttribute("aria-current");

    observer.show(groupElement("birds/songs"));

    expect(groupLink("Songs")).toHaveAttribute("aria-current", "location");

    observer.show(groupElement("birds/songs"), 0);

    expect(groupLink("Nests")).toHaveAttribute("aria-current", "location");
  });

  it("goes to a group chosen, in place of the address", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        return new DOMRect(0, this.id === "birds/nests" ? 480 : 0, 100, 100);
      },
    );
    await openAt("#birds");
    const before = history.length;

    fireEvent.click(groupLink("Nests"));

    expect(location.hash).toBe("#birds/nests");
    expect(history.length).toBe(before);
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 480, behavior: "smooth" });
  });
});

describe("in a narrow window", () => {
  it("opens the sidebar from the page's bar, and closes it on a tool chosen", async () => {
    vi.stubGlobal("innerWidth", 600);
    await openAt("#birds");

    expect(screen.queryByRole("navigation", { name: "Tools" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Toggle Sidebar" }));
    fireEvent.click(await screen.findByRole("link", { name: "Cats" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Sidebar" })).not.toBeInTheDocument(),
    );
    expect(shownTool()).toBe("Cats");
  });
});

describe("a group with a heading", () => {
  const heading = (name: string | RegExp) => screen.getByRole("button", { name });
  const folded = async () =>
    (await fakeBrowser.storage.local.get("options.folded"))["options.folded"];

  it("is unfolded at first, and one without a heading does not fold", async () => {
    await openAt("#birds");

    expect(
      screen
        .getAllByRole("button", { expanded: true })
        .map((button) => button.textContent),
    ).toEqual(["Songs", "Nests (3)"]);
    expect(screen.queryByRole("button", { expanded: false })).not.toBeInTheDocument();
    expect(screen.getByText("Feed them in winter.")).toBeVisible();
  });

  it("folds by its heading, and unfolds again", async () => {
    await openAt("#birds");

    fireEvent.click(heading("Nests (3)"));

    expect(heading("Nests (3)")).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Three nests in the hedge.")).not.toBeVisible();
    expect(screen.getByText("Robins sing at dawn.")).toBeVisible();

    fireEvent.click(heading("Nests (3)"));

    expect(heading("Nests (3)")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Three nests in the hedge.")).toBeVisible();
  });

  it("stays folded on the next visit, and folds as another options page folds it", async () => {
    await openAt("#birds");
    fireEvent.click(heading("Songs"));
    await waitFor(async () => expect(await folded()).toEqual(["birds/songs"]));
    cleanup();

    await openAt("#birds");

    expect(heading("Songs")).toHaveAttribute("aria-expanded", "false");
    expect(heading("Nests (3)")).toHaveAttribute("aria-expanded", "true");

    await fakeBrowser.storage.local.set({
      "options.folded": ["birds/songs", "birds/nests"],
    });

    await waitFor(() =>
      expect(heading("Nests (3)")).toHaveAttribute("aria-expanded", "false"),
    );
  });

  it("shows what a row of it says stands in the way while it is folded, and folds once that is put right", async () => {
    await openAt("#birds");
    fireEvent.click(heading("Nests (3)"));

    fireEvent.click(screen.getByRole("button", { name: "Cut the hedge" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "The nests have nowhere to go.",
      ),
    );
    expect(heading(/^Nests \(3\)/)).toHaveAttribute("aria-expanded", "true");
    expect(heading(/^Nests \(3\)/)).toHaveTextContent(
      "Nests (3)· folds once this is put right",
    );
    expect(await folded()).toEqual(["birds/nests"]);

    fireEvent.click(screen.getByRole("button", { name: "Plant the hedge" }));

    await waitFor(() =>
      expect(heading("Nests (3)")).toHaveAttribute("aria-expanded", "false"),
    );
  });

  it("is unfolded as the sidebar goes to it", async () => {
    await openAt("#birds");
    fireEvent.click(heading("Nests (3)"));
    await waitFor(async () => expect(await folded()).toEqual(["birds/nests"]));

    fireEvent.click(groupLink("Nests"));

    expect(heading("Nests (3)")).toHaveAttribute("aria-expanded", "true");
    await waitFor(async () => expect(await folded()).toEqual([]));
  });
});
