import { afterEach, describe, expect, it, vi } from "vitest";
import { until } from "./until";

afterEach(() => vi.useRealTimers());

describe("waiting for something in a page", () => {
  it("answers at once with what is there", async () => {
    document.body.innerHTML = "<p>there</p>";

    expect(await until(() => document.querySelector("p"), 0)).toHaveTextContent(
      "there",
    );
  });

  it("sees it as the page changes, with no timer to ask again", async () => {
    // No timer comes: the clock stands still.
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval"] });
    document.body.innerHTML = "<button>Like</button>";
    const button = document.querySelector("button");

    const turned = until(() => button?.getAttribute("data-testid") === "unlike", 1_000);
    const drawn = until(() => document.querySelector("menu"), 1_000);
    button?.setAttribute("data-testid", "unlike");
    document.body.append(document.createElement("menu"));

    expect(await turned).toBe(true);
    expect(await drawn).toBe(document.querySelector("menu"));
  });

  it("gives up once its time is up", async () => {
    document.body.innerHTML = "";

    expect(await until(() => document.querySelector("p"), 20)).toBeNull();
  });
});
