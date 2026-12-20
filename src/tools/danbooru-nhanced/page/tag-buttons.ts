// + and − beside each tag of the sidebar (`#tag-box` of a list of posts,
// `#tag-list` of a post's page), as the user script has them: a click adds the
// tag to the search, or excludes it, and searches; a shift-click only changes
// the query. Tags the site adds later get theirs as well. The settings hide
// them all at once (`dbx-no-tag-buttons` on the page's root).
import type { FilterBar } from "./filter-bar";
import { debounce, h } from "./h";

const TAGS = "#tag-box li[data-tag-name], #tag-list li[data-tag-name]";

/**
 * Give the sidebar's tags their buttons, now and as tags are added, until
 * `signal` stops it: then no tag gets buttons any more, not even one added
 * just before.
 */
export function initTagButtons(bar: FilterBar, signal?: AbortSignal): MutationObserver {
  const tagButton = (tag: string, negated: boolean) => {
    const label = `${negated ? "Exclude" : "Include"} ${tag}`;
    return h("button", {
      type: "button",
      class: `dbx-tag-btn ${negated ? "dbx-tag-exclude" : "dbx-tag-include"}`,
      text: negated ? "−" : "+",
      title: `${label} (shift-click to edit the query without searching)`,
      "aria-label": label,
      on: {
        click: (event) => {
          event.preventDefault();
          bar.setTag(tag, negated, !event.shiftKey);
        },
      },
    });
  };

  const enhance = () => {
    // A change heard before the stop is drawn a moment later (`debounce`),
    // when the page may be gone.
    if (signal?.aborted) return;
    for (const li of document.querySelectorAll<HTMLElement>(TAGS)) {
      if (li.querySelector(".dbx-tag-actions")) continue;
      const wikiLink = li.querySelector("a.wiki-link");
      const tag = li.dataset.tagName;
      if (!wikiLink || !tag) continue;
      // On a post's page the wiki link is in a span of its own.
      const before = wikiLink.parentElement === li ? wikiLink : wikiLink.parentElement;
      li.insertBefore(
        h("span", { class: "dbx-tag-actions" }, [
          tagButton(tag, false),
          tagButton(tag, true),
        ]),
        before,
      );
    }
  };

  enhance();
  const observer = new MutationObserver(debounce(enhance, 100));
  observer.observe(document.getElementById("sidebar") ?? document.body, {
    childList: true,
    subtree: true,
  });
  signal?.addEventListener("abort", () => observer.disconnect(), { once: true });
  return observer;
}

/** Show the buttons, or hide them, as the settings say. */
export function showTagButtons(shown: boolean): void {
  document.documentElement.classList.toggle("dbx-no-tag-buttons", !shown);
}
