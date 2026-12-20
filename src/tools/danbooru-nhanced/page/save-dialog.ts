// "Save current…" of the saved searches' menu, as the user script has it: the
// query, a name, the names there are to pick from, and a warning, with
// "Overwrite", where a search of that name is saved already.
import { nameSuggestions, savedAs, saveSearch } from "../saved-searches";
import * as settings from "../settings";
import type { SavedSearch } from "../settings";
import { h } from "./h";
import { openDialog, toast } from "./overlays";

/**
 * Open the dialog with `query`, the current search in its canonical form.
 * `searches` are the searches saved now, which its names come from; the save
 * reads the list anew, so that one saved in another tab since is kept.
 */
export function openSaveDialog({
  query,
  searches,
  onSaved,
}: {
  query: string;
  searches: readonly SavedSearch[];
  onSaved: (list: SavedSearch[]) => void;
}): void {
  const queryInput = h("input", {
    type: "text",
    value: query,
    on: { input: refresh, keydown: submitOnEnter },
  });
  const nameInput = h("input", {
    type: "text",
    placeholder: "Defaults to the query",
    on: { input: refresh, keydown: submitOnEnter },
  });
  const suggestions = h("div", { class: "dbx-suggestions" });
  const warning = h("div", { class: "dbx-notice dbx-notice-warning", hidden: true });
  const saveButton = h("button", {
    type: "button",
    class: "button-primary button-sm",
    text: "Save",
    on: { click: () => void save() },
  });

  function submitOnEnter(event: KeyboardEvent) {
    if (event.key === "Enter") {
      event.preventDefault();
      void save();
    }
  }

  function refresh() {
    suggestions.replaceChildren(
      ...nameSuggestions(searches, nameInput.value).map((name) =>
        h("button", {
          type: "button",
          class: "dbx-pill",
          text: name,
          on: {
            click: () => {
              nameInput.value = name;
              refresh();
              nameInput.focus();
            },
          },
        }),
      ),
    );
    const { name, existing } = savedAs(searches, {
      name: nameInput.value,
      query: queryInput.value,
    });
    warning.hidden = !existing;
    if (existing)
      warning.textContent = `"${name}" already exists with the query "${existing.query}". Saving will overwrite it.`;
    saveButton.textContent = existing ? "Overwrite" : "Save";
    saveButton.disabled = !queryInput.value.trim();
  }

  async function save() {
    if (!queryInput.value.trim()) return;
    saveButton.disabled = true;
    try {
      const kept = await settings.get("savedSearches");
      const saved = saveSearch(kept, {
        name: nameInput.value,
        query: queryInput.value,
      });
      await settings.set("savedSearches", saved.list);
      dialog.close();
      toast(`Saved "${saved.name}".`);
      onSaved(saved.list);
    } catch {
      saveButton.disabled = false;
      toast("The search could not be saved.", "error");
    }
  }

  const label = (text: string, input: HTMLInputElement) =>
    h("label", { class: "dbx-label" }, [text, input]);

  const dialog = openDialog({
    title: "Save search",
    body: [
      h("div", {}, label("Query", queryInput)),
      h("div", {}, [label("Name", nameInput), suggestions]),
      warning,
    ],
    footer: h("div", { class: "dbx-dialog-actions" }, [
      h("button", {
        type: "button",
        class: "button-outline-primary button-sm",
        text: "Cancel",
        on: { click: () => dialog.close() },
      }),
      saveButton,
    ]),
  });
  refresh();
  nameInput.focus();
}
