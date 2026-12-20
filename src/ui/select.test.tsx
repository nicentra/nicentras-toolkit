import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/ui/select";

const STORES = [
  { value: "firefox-default", label: "No container" },
  { value: "firefox-container-1", label: "Personal" },
];

function Store() {
  return (
    <Select items={STORES} defaultValue="firefox-container-1">
      <SelectTrigger aria-label="Container">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {STORES.map((store) => (
          <SelectItem key={store.value} value={store.value}>
            {store.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

describe("SelectTrigger", () => {
  it("holds its value alone as its text, with the chevron and nothing in it", () => {
    render(<Store />);

    const trigger = screen.getByRole("combobox", { name: "Container" });
    // Base UI's icon has "▼" as its own child where it is given none, and
    // with `render` that went into the chevron's <svg>: drawn by nothing,
    // and read as the trigger's text.
    expect(trigger.textContent).toBe("Personal");
    const chevron = trigger.querySelector("svg");
    expect(chevron).not.toBeNull();
    expect(chevron?.textContent).toBe("");
    expect(chevron).toHaveAttribute("aria-hidden", "true");
  });
});
