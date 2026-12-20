import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  POST_TAGS,
  postPage,
  postsPage,
  SIDEBAR_TAGS,
  showDanbooru,
} from "../../../test/danbooru";
import { userOf } from "../query";
import { DEFAULTS } from "../settings";
import { initFilterBar } from "./filter-bar";
import { initTagButtons, showTagButtons } from "./tag-buttons";

/** Danbooru's `page` with the bar and the tags' buttons, and what it searched. */
function withButtons(page: string) {
  showDanbooru(page);
  const bar = initFilterBar({
    user: userOf(document.body),
    kept: { savedSearches: [], toolbarItems: DEFAULTS.toolbarItems },
    onManage: () => undefined,
  });
  if (!bar) throw new Error("The bar was not made.");
  const observer = initTagButtons(bar);
  const input = document.getElementById("tags") as HTMLInputElement;
  const submitted: string[] = [];
  input.form?.addEventListener("submit", (event) => {
    event.preventDefault();
    submitted.push(input.value);
  });
  return { input, submitted, observer };
}

const include = (tag: string) => screen.getByRole("button", { name: `Include ${tag}` });
const exclude = (tag: string) => screen.getByRole("button", { name: `Exclude ${tag}` });

describe("the tags' buttons", () => {
  it("stand before each tag of a list of posts", () => {
    withButtons(postsPage());

    for (const tag of SIDEBAR_TAGS) {
      const item = document.querySelector(`#tag-box li[data-tag-name="${tag}"]`);
      expect(item?.firstElementChild).toContainElement(include(tag));
      expect(item?.firstElementChild).toContainElement(exclude(tag));
    }
  });

  it("stand before each tag of a post", () => {
    withButtons(postPage());

    for (const tag of Object.values(POST_TAGS).flat()) {
      const item = document.querySelector(`#tag-list li[data-tag-name="${tag}"]`);
      expect(item?.firstElementChild).toContainElement(include(tag));
    }
  });

  it("add a tag to the search, or exclude it, and search", () => {
    const { input, submitted } = withButtons(postsPage({ tags: "rating:g red_scarf" }));

    fireEvent.click(include("harbor_(place)"));
    fireEvent.click(exclude("red_scarf"));

    expect(submitted).toEqual([
      "rating:g red_scarf harbor_(place)",
      "rating:g -red_scarf harbor_(place)",
    ]);
    expect(input.value).toBe("rating:g -red_scarf harbor_(place)");
  });

  it("only change the query on a shift-click", () => {
    const { input, submitted } = withButtons(postsPage({ tags: "red_scarf" }));

    fireEvent.click(include("two_cats"), { shiftKey: true });

    expect(input.value).toBe("red_scarf two_cats");
    expect(submitted).toEqual([]);
  });

  it("come to a tag the site adds later", async () => {
    const { observer } = withButtons(postsPage());
    const list = document.querySelector("#tag-box ul");
    const added = document.createElement("li");
    added.dataset.tagName = "new_tag";
    const link = document.createElement("a");
    link.className = "wiki-link";
    added.append(link);

    list?.append(added);

    await expect.poll(() => added.firstElementChild?.className).toBe("dbx-tag-actions");
    expect(include("new_tag")).toBeInTheDocument();
    observer.disconnect();
  });

  it("are hidden together, and shown again", () => {
    withButtons(postsPage());

    showTagButtons(false);
    expect(document.documentElement).toHaveClass("dbx-no-tag-buttons");
    showTagButtons(true);
    expect(document.documentElement).not.toHaveClass("dbx-no-tag-buttons");
  });
});
