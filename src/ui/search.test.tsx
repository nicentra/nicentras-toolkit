import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Fish, Flower } from "lucide-react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { heldIntersectionObserver } from "../test/observers";
import { FieldReason } from "./field-reason";
import { FoundFlag, FoundSettingsRow } from "./found-rows";
import { Found } from "./search";
import { Problem } from "./standing";
import { ToolGroup } from "./tool-group";
import { type ToolPage, ToolPages } from "./tool-pages";
import { type Tool, ToolPart, ToolSection } from "./tool-section";

const GARDEN: Tool = { id: "garden", icon: Flower, title: "Garden", blurb: "Of it." };
const POND: Tool = { id: "pond", icon: Fish, title: "Pond", blurb: "Of the pond." };

const nothing = () => undefined;

/** A bed of the garden, an entry of its list, renamed where it stands. */
function Bed({
  name,
  added,
  onRename,
}: {
  name: string;
  added: boolean;
  onRename: (name: string) => void;
}) {
  return (
    <Found as="li" words={[name]} added={added}>
      <input
        aria-label="Bed"
        value={name}
        onChange={(event) => onRename(event.target.value)}
      />
    </Found>
  );
}

function GardenSection() {
  const [beds, setBeds] = useState(["Tulips", "Daisies"]);
  const [gate, setGate] = useState(false);
  const [padlock, setPadlock] = useState("");
  const [cellar, setCellar] = useState(false);
  return (
    <ToolSection tool={GARDEN}>
      {gate && (
        <ToolPart>
          <Problem>The gate is open.</Problem>
        </ToolPart>
      )}
      <ToolGroup
        id="watering"
        title="Watering"
        blurb="When the plants are given water."
      >
        <FoundFlag
          label="Water at dawn"
          help="Before the sun is up."
          on={false}
          onChange={nothing}
        />
        <FoundFlag
          label="Water at dusk"
          help="Once the sun is down."
          on={false}
          onChange={nothing}
        />
      </ToolGroup>
      <ToolGroup id="beds" title="Beds">
        <FoundSettingsRow
          labelId="soil"
          label="Soil"
          help="What the beds are dug into."
          words={["Compost"]}
        >
          <span>Loamy</span>
        </FoundSettingsRow>
        <ul aria-label="Beds">
          {beds.map((bed, at) => (
            <Bed
              // oxlint-disable-next-line react/no-array-index-key -- a bed is renamed where it stands
              key={at}
              name={bed}
              added={bed === "Ferns"}
              onRename={(name) =>
                setBeds(beds.map((other, place) => (place === at ? name : other)))
              }
            />
          ))}
        </ul>
        <button type="button" onClick={() => setBeds([...beds, "Ferns"])}>
          Plant ferns
        </button>
      </ToolGroup>
      <ToolGroup id="shed" title="Shed">
        <FoundSettingsRow
          labelId="lock"
          label="Lock"
          help="The shed's padlock."
          under={<FieldReason id="lock-reason">{padlock}</FieldReason>}
        >
          <button type="button" onClick={() => setPadlock("The padlock is rusty.")}>
            Try the padlock
          </button>
        </FoundSettingsRow>
      </ToolGroup>
      <ToolGroup id="cellar" title="Cellar">
        {cellar ? (
          <FoundFlag
            label="Wine rack"
            help="Where the bottles lie."
            on={false}
            onChange={nothing}
          />
        ) : (
          <p>The cellar is locked.</p>
        )}
      </ToolGroup>
      <ToolPart>
        <button type="button" onClick={() => setGate(true)}>
          Leave the gate open
        </button>
        <button type="button" onClick={() => setCellar(true)}>
          Unlock the cellar
        </button>
      </ToolPart>
    </ToolSection>
  );
}

function PondSection() {
  return (
    <ToolSection tool={POND}>
      <ToolGroup id="fish" title="Fish">
        <FoundFlag label="Feed the fish" on={false} onChange={nothing} />
      </ToolGroup>
    </ToolSection>
  );
}

const PAGES: ToolPage[] = [
  { tool: GARDEN, Section: GardenSection },
  { tool: POND, Section: PondSection },
];

/** The options page, opened at `hash`, once it has drawn the tool's page. */
async function openAt(hash: string) {
  history.replaceState(null, "", `/options.html${hash}`);
  render(<ToolPages pages={PAGES} />);
  await screen.findByRole("region");
}

const field = () => screen.getByRole("textbox", { name: "Filter the settings" });
const type = (typed: string) => fireEvent.change(field(), { target: { value: typed } });

/** The rows shown, by their names, as a screen reader finds them. */
const rows = () =>
  screen
    .queryAllByRole("group")
    .map((row) => row.getAttribute("aria-labelledby"))
    .map((id) => document.getElementById(id ?? "")?.textContent);

/** The groups shown, by their headings. */
const groups = () =>
  screen.queryAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);

/** The beds shown, by their names. */
const beds = () =>
  within(screen.getByRole("list", { name: "Beds" }))
    .queryAllByRole("textbox", { name: "Bed" })
    .map((bed) => (bed as HTMLInputElement).value);

/** The groups the sidebar lists under the tool, by their names. */
function sidebarGroups() {
  const list = screen.queryByRole("list", { name: "Groups of Garden" });
  return list
    ? within(list)
        .getAllByRole("link")
        .map((link) => link.textContent)
    : [];
}

const heading = (name: string | RegExp) => screen.getByRole("button", { name });
const folded = async () =>
  (await fakeBrowser.storage.local.get("options.folded"))["options.folded"];

beforeEach(() => {
  vi.spyOn(fakeBrowser.runtime, "getManifest").mockReturnValue({
    manifest_version: 3,
    name: "Nicentra's Toolkit",
    version: "1.2.3",
  });
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  heldIntersectionObserver();
});

describe("the page's search", () => {
  it("shows everything while nothing is typed", async () => {
    await openAt("#garden");

    expect(field()).toHaveValue("");
    expect(groups()).toEqual(["Watering", "Beds", "Shed", "Cellar"]);
    expect(rows()).toEqual(["Water at dawn", "Water at dusk", "Soil", "Lock"]);
    expect(beds()).toEqual(["Tulips", "Daisies"]);
  });

  it("finds a row by its label and what it does, every word typed, in any case", async () => {
    await openAt("#garden");

    type("DAWN");

    expect(rows()).toEqual(["Water at dawn"]);
    expect(groups()).toEqual(["Watering"]);

    type("sun  Down");

    expect(rows()).toEqual(["Water at dusk"]);

    type("water sun");

    expect(rows()).toEqual(["Water at dawn", "Water at dusk"]);
  });

  it("does not find a row that holds only some of the words", async () => {
    await openAt("#garden");

    type("dawn dusk");

    expect(rows()).toEqual([]);
    expect(groups()).toEqual([]);
  });

  it("finds a row by the words it says beside its label", async () => {
    await openAt("#garden");

    type("compost");

    expect(rows()).toEqual(["Soil"]);
    expect(groups()).toEqual(["Beds"]);
    expect(beds()).toEqual([]);
  });

  it("finds a group by its heading or what it is for, with all its rows", async () => {
    await openAt("#garden");

    type("plants");

    expect(groups()).toEqual(["Watering"]);
    expect(rows()).toEqual(["Water at dawn", "Water at dusk"]);

    type("beds");

    expect(groups()).toEqual(["Beds"]);
    expect(rows()).toEqual(["Soil"]);
    expect(beds()).toEqual(["Tulips", "Daisies"]);
  });

  it("finds the entries of a list, and shows those it finds", async () => {
    await openAt("#garden");

    type("tulip");

    expect(groups()).toEqual(["Beds"]);
    expect(beds()).toEqual(["Tulips"]);
    expect(rows()).toEqual([]);
  });

  it("lists in the sidebar only the groups it finds", async () => {
    await openAt("#garden");
    expect(sidebarGroups()).toEqual(["Watering", "Beds", "Shed", "Cellar"]);

    type("tulip");

    expect(sidebarGroups()).toEqual(["Beds"]);

    type("dusk");

    expect(sidebarGroups()).toEqual(["Watering"]);

    type("");

    expect(sidebarGroups()).toEqual(["Watering", "Beds", "Shed", "Cellar"]);
  });

  it("says where nothing is found, with what was typed", async () => {
    await openAt("#garden");

    type("  orchids ");

    expect(screen.getByText("Nothing on this page holds “orchids”.")).toBeVisible();
    expect(groups()).toEqual([]);
    expect(sidebarGroups()).toEqual([]);

    type("tulip");

    expect(screen.queryByText(/Nothing on this page/)).not.toBeInTheDocument();
  });

  it("shows a folded group that holds what was found unfolded, and folds it again once the field is emptied, keeping what is kept", async () => {
    await openAt("#garden");
    fireEvent.click(heading("Watering"));
    await waitFor(async () => expect(await folded()).toEqual(["garden/watering"]));

    type("dawn");

    expect(heading(/^Watering/)).toHaveAttribute("aria-expanded", "true");
    expect(heading(/^Watering/)).toHaveTextContent(
      "Watering· folds again once the search is emptied",
    );
    expect(screen.getByRole("switch", { name: "Water at dawn" })).toBeVisible();
    expect(await folded()).toEqual(["garden/watering"]);

    fireEvent.click(screen.getByRole("button", { name: "Clear the filter" }));

    expect(heading("Watering")).toHaveAttribute("aria-expanded", "false");
    expect(await folded()).toEqual(["garden/watering"]);
  });

  it("keeps an entry in sight while it changes, until what is typed does", async () => {
    await openAt("#garden");
    type("tulip");

    fireEvent.change(screen.getByDisplayValue("Tulips"), {
      target: { value: "Roses" },
    });

    expect(beds()).toEqual(["Roses"]);

    type("tulips");

    expect(screen.getByDisplayValue("Roses")).not.toBeVisible();
    expect(groups()).toEqual([]);
  });

  it("shows an entry the owner adds while something is typed", async () => {
    await openAt("#garden");
    type("tulip");

    fireEvent.click(screen.getByRole("button", { name: "Plant ferns" }));

    expect(beds()).toEqual(["Tulips", "Ferns"]);
  });

  it("finds the rows that come in while something is typed by their words", async () => {
    await openAt("#garden");
    type("bottles");

    expect(groups()).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Unlock the cellar" }));

    expect(groups()).toEqual(["Cellar"]);
    expect(rows()).toEqual(["Wine rack"]);
  });

  it("does not show the rows that come in while something is typed that they do not hold", async () => {
    await openAt("#garden");
    type("dawn");

    fireEvent.click(screen.getByRole("button", { name: "Unlock the cellar" }));

    expect(groups()).toEqual(["Watering"]);
    expect(rows()).toEqual(["Water at dawn"]);
  });

  it("says a problem whatever is typed: one of the page's, and one of a row with its group", async () => {
    await openAt("#garden");
    fireEvent.click(screen.getByRole("button", { name: "Try the padlock" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave the gate open" }));

    type("dawn");

    await waitFor(() =>
      expect(screen.getByText("The padlock is rusty.")).toBeVisible(),
    );
    expect(screen.getByText("The gate is open.")).toBeVisible();
    expect(groups()).toEqual(["Watering", "Shed"]);
    expect(rows()).toEqual(["Water at dawn", "Lock"]);
    expect(sidebarGroups()).toEqual(["Watering", "Shed"]);
  });

  it("has a field of its own on each tool's page, empty as the page is shown", async () => {
    await openAt("#garden");
    type("tulip");

    fireEvent.click(screen.getByRole("link", { name: "Pond" }));

    expect(field()).toHaveValue("");
    expect(rows()).toEqual(["Feed the fish"]);

    fireEvent.click(screen.getByRole("link", { name: "Garden" }));

    expect(field()).toHaveValue("");
    expect(beds()).toEqual(["Tulips", "Daisies"]);
  });
});
