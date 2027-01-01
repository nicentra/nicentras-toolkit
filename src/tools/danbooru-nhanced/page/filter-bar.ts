// The filter bar, as the user script has it: it takes the site's search form
// into itself, under it its controls (the order, the ratings, the date, the
// favourites, a spacer, the preview's two toggles and the saved searches),
// each of which writes its part of the query into the search field and reads
// it back as the field is typed in. The toggles are the preview's
// (`preview/toggles.ts`), which the bar only places.
import { Bookmark, Calendar, Check, ChevronDown, PenLine, Plus, X } from "lucide";
import {
  canonicalQuery,
  DATE_MODES,
  type DateMode,
  describeDateRange,
  FAV_OPTIONS,
  ORDERS,
  parseQuery,
  type Query,
  RATINGS,
  type RatingKey,
  serializeQuery,
  setTag,
  type User,
} from "../query";
import { type Settings, shownName, type ToolbarId } from "../settings";
import { type Child, h, icon, iconButton } from "./h";
import type { NewInSearches, Row } from "./new-posts";
import { popover, toast } from "./overlays";
import { openSaveDialog } from "./save-dialog";

export type FilterBar = {
  /** Show in the controls what the search field says. */
  sync: () => void;
  /** Lay the controls out as the settings say: their order, and which are shown. */
  arrange: () => void;
  /** Add a tag to the search, or exclude it, and search where `submit`. */
  setTag: (tag: string, negated: boolean, submit: boolean) => void;
};

/**
 * Put the bar at the top of the page's main column, with the site's search
 * form in it. Nothing where the page has no search. `kept` is what the
 * settings are now, which the caller keeps current; `onManage` shows where
 * the saved searches are managed; `toggles` are the preview's; `news` is how
 * many new posts the saved searches have, which their menu and its button say.
 */
export function initFilterBar({
  user,
  kept,
  onManage,
  toggles,
  news,
}: {
  user: User;
  kept: Pick<Settings, "savedSearches" | "toolbarItems">;
  onManage: () => void;
  toggles?: { preview: HTMLElement; sound: HTMLElement };
  news?: NewInSearches;
}): FilterBar | null {
  const parts = searchParts();
  if (!parts) return null;
  const { page, form, input } = parts;

  const read = () => parseQuery(input.value, user);
  const canonical = (query: string) => canonicalQuery(query, user);
  const pillValue = (text = "") => h("span", { class: "dbx-pill-value", text });

  // The order
  const orderValue = pillValue();
  const orderPill = h(
    "button",
    {
      type: "button",
      class: "dbx-pill",
      "aria-haspopup": "menu",
      "aria-expanded": "false",
      on: { click: () => popover.toggle(orderPill, buildOrderMenu) },
    },
    [orderValue, icon(ChevronDown)],
  );

  function buildOrderMenu() {
    const { order } = read();
    return ORDERS.map((option) =>
      h(
        "button",
        {
          type: "button",
          class: "dbx-menu-item",
          role: "menuitemradio",
          "aria-checked": String(option.value === order),
          on: {
            click: () => {
              update((model) => {
                model.order = option.value;
              });
              popover.close();
              orderPill.focus();
            },
          },
        },
        [
          h("span", { class: "dbx-menu-check" }, icon(Check)),
          h("span", { class: "dbx-menu-name", text: option.label }),
        ],
      ),
    );
  }

  // The ratings
  const ratingChips = RATINGS.map((rating) =>
    h("button", {
      type: "button",
      class: "dbx-rating",
      dataset: { rating: rating.key },
      text: rating.key.toUpperCase(),
      on: {
        click: (event) => cycleRating(rating.key, event.shiftKey),
        contextmenu: (event) => {
          event.preventDefault();
          cycleRating(rating.key, true);
        },
      },
    }),
  );
  const clearRatings = iconButton(
    X,
    "Clear ratings",
    () =>
      update((model) => {
        for (const key of Object.keys(model.ratings) as RatingKey[])
          model.ratings[key] = 0;
      }),
    "dbx-icon-btn-sm",
  );

  function cycleRating(key: RatingKey, excludeDirectly: boolean) {
    update((model) => {
      const state = model.ratings[key];
      if (excludeDirectly) model.ratings[key] = state === -1 ? 0 : -1;
      else model.ratings[key] = state === 0 ? 1 : state === 1 ? -1 : 0;
    });
  }

  // The date
  const dateValue = pillValue();
  const datePill = h(
    "button",
    {
      type: "button",
      class: "dbx-pill",
      "aria-haspopup": "dialog",
      "aria-expanded": "false",
      title: "Filter by upload date",
      on: {
        click: () => {
          const el = popover.toggle(datePill, buildDatePanel);
          el?.querySelector<HTMLInputElement>(
            'input[type="date"]:not([hidden])',
          )?.focus();
        },
      },
    },
    [icon(Calendar), dateValue, icon(ChevronDown)],
  );

  function buildDatePanel() {
    const state = { mode: "from" as DateMode, from: "", to: "", ...read().date };
    const submitOnEnter = (event: KeyboardEvent) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      popover.close();
      form.requestSubmit();
    };
    const dateInput = (key: "from" | "to", label: string) => {
      const field = h("input", {
        type: "date",
        class: "dbx-date-input",
        value: state[key],
        "aria-label": label,
        on: {
          change: () => {
            state[key] = field.value;
            apply();
          },
          keydown: submitOnEnter,
        },
      });
      return field;
    };
    const fromInput = dateInput("from", "Start date");
    const toInput = dateInput("to", "End date");
    const separator = h("span", { class: "dbx-date-sep", text: "–" });
    const modeButtons = DATE_MODES.map((option) =>
      h("button", {
        type: "button",
        dataset: { mode: option.value },
        text: option.label,
        on: { click: () => setMode(option.value) },
      }),
    );

    function setMode(mode: DateMode) {
      if (mode === "until" && !state.to) state.to = state.from;
      if (mode !== "until" && !state.from) state.from = state.to;
      state.mode = mode;
      fromInput.value = state.from;
      toInput.value = state.to;
      render();
      apply();
      (mode === "until" ? toInput : fromInput).focus();
    }

    function render() {
      for (const button of modeButtons)
        button.setAttribute("aria-pressed", String(button.dataset.mode === state.mode));
      fromInput.hidden = state.mode === "until";
      toInput.hidden = state.mode === "on" || state.mode === "from";
      separator.hidden = state.mode !== "between";
    }

    // The query is left as it is while a range is half filled in.
    function apply() {
      const needsFrom = state.mode !== "until";
      const needsTo = state.mode === "until" || state.mode === "between";
      const missing = (needsFrom && !state.from) || (needsTo && !state.to);
      const empty = !(needsFrom && state.from) && !(needsTo && state.to);
      if (missing && !empty) return;
      update((model) => {
        if (missing) model.date = null;
        else if (state.mode === "between") {
          const [from = "", to = ""] = [state.from, state.to].sort();
          model.date = { mode: "between", from, to };
        } else {
          model.date = {
            mode: state.mode,
            from: needsFrom ? state.from : "",
            to: needsTo ? state.to : "",
          };
        }
      });
    }

    render();
    return h("div", { class: "dbx-date-panel" }, [
      h(
        "div",
        { class: "dbx-segmented", role: "group", "aria-label": "Date mode" },
        modeButtons,
      ),
      h("div", { class: "dbx-date-inputs" }, [fromInput, separator, toInput]),
      h("div", { class: "dbx-date-hint", text: "Upload date, both ends inclusive." }),
      h("div", { class: "dbx-popover-footer" }, [
        h(
          "button",
          {
            type: "button",
            class: "dbx-menu-item",
            on: {
              click: () => {
                update((model) => {
                  model.date = null;
                });
                popover.close();
                datePill.focus();
              },
            },
          },
          [icon(X), "Clear"],
        ),
      ]),
    ]);
  }

  // The favourites
  const favButtons = FAV_OPTIONS.map((option) =>
    h("button", {
      type: "button",
      "aria-pressed": "false",
      dataset: { fav: option.value },
      text: option.label,
      on: {
        click: () =>
          update((model) => {
            model.fav = option.value;
          }),
      },
    }),
  );

  // The saved searches
  const savedValue = pillValue("Saved searches");
  const savedNew = h("span", { class: "dbx-new", hidden: true });
  let savedRows: Row[] = [];
  const savedPill = h(
    "button",
    {
      type: "button",
      class: "dbx-pill",
      "aria-haspopup": "menu",
      "aria-expanded": "false",
      on: {
        click: () => {
          const el = popover.toggle(savedPill, buildSavedMenu);
          if (el) popover.closed = news?.menuOpen(savedRows);
          el?.querySelector<HTMLInputElement>(".dbx-popover-filter")?.focus();
        },
      },
    },
    [icon(Bookmark), savedValue, savedNew, icon(ChevronDown)],
  );

  function buildSavedMenu(): Child[] {
    const searches = kept.savedSearches;
    const current = canonical(input.value);
    const slots = searches.map(() => h("span", { class: "dbx-menu-new" }));
    const items = searches.map((search, at) =>
      h(
        "a",
        {
          class: "dbx-menu-item",
          role: "menuitemradio",
          href: `/posts?tags=${encodeURIComponent(search.query)}`,
          title: search.query,
          "aria-checked": String(canonical(search.query) === current),
          dataset: { filter: `${search.name} ${search.query}`.toLowerCase() },
        },
        [
          h("span", { class: "dbx-menu-check" }, icon(Check)),
          h("span", { class: "dbx-menu-text" }, [
            h("span", { class: "dbx-menu-name", text: shownName(search) }),
            search.name
              ? h("span", { class: "dbx-menu-sub", text: search.query })
              : null,
          ]),
          slots[at],
        ],
      ),
    );
    savedRows = items.flatMap((item, at) => {
      const [search, slot] = [searches[at], slots[at]];
      return search && slot ? [{ query: search.query, item, slot }] : [];
    });

    const filter = searches.length
      ? h("input", {
          type: "search",
          class: "dbx-popover-filter",
          placeholder: "Filter saved searches…",
          "aria-label": "Filter saved searches",
          on: {
            input: () => {
              const term = filter?.value.trim().toLowerCase() ?? "";
              for (const item of items)
                item.hidden = !!term && !item.dataset.filter?.includes(term);
            },
            keydown: (event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                items.find((item) => !item.hidden)?.click();
              }
            },
          },
        })
      : null;

    return [
      filter,
      h(
        "div",
        { class: "dbx-menu-list dbx-saved-list" },
        items.length
          ? items
          : h("div", { class: "dbx-popover-empty", text: "No saved searches yet." }),
      ),
      h("div", { class: "dbx-popover-footer" }, [
        h(
          "button",
          {
            type: "button",
            class: "dbx-menu-item",
            on: {
              click: () => {
                const query = input.value.trim();
                if (!query) {
                  popover.close();
                  toast("Enter a search query first.", "error");
                  return;
                }
                openSaveDialog({
                  query: canonical(query),
                  searches: kept.savedSearches,
                  onSaved: (list) => {
                    kept.savedSearches = list;
                    sync();
                  },
                });
              },
            },
          },
          [icon(Plus), "Save current…"],
        ),
        h(
          "button",
          {
            type: "button",
            class: "dbx-menu-item",
            on: {
              click: () => {
                popover.close();
                onManage();
              },
            },
          },
          [icon(PenLine), "Manage…"],
        ),
      ]),
    ];
  }

  const field = (label: string, control: HTMLElement) =>
    h("div", { class: "dbx-field" }, [
      h("span", { class: "dbx-field-label", text: label }),
      control,
    ]);

  // The controls by their ids. One that is not here is not shown: the
  // favourites where nobody is signed in.
  const items: Partial<Record<ToolbarId, HTMLElement>> = {
    ...toggles,
    order: field("Order", orderPill),
    rating: field(
      "Rating",
      h("div", { class: "dbx-field" }, [
        h(
          "div",
          { class: "dbx-segmented", role: "group", "aria-label": "Ratings" },
          ratingChips,
        ),
        clearRatings,
      ]),
    ),
    date: field("Date", datePill),
    spacer: h("div", { class: "dbx-spacer" }),
    saved: savedPill,
  };
  if (user.signedIn)
    items.favorites = field(
      "Favorites",
      h(
        "div",
        { class: "dbx-segmented", role: "group", "aria-label": "Favorites" },
        favButtons,
      ),
    );
  const filters = h("div", { class: "dbx-filters" });

  function arrange() {
    popover.close();
    const shown = kept.toolbarItems
      .filter((item) => item.visible)
      .flatMap((item) => items[item.id] ?? []);
    filters.replaceChildren(...shown);
    filters.hidden = shown.every((el) => el === items.spacer);
  }

  const toolbar = h("div", { id: "dbx-toolbar" }, [form, filters]);
  arrange();
  document.getElementById("search-box")?.classList.add("dbx-hidden");
  page.prepend(toolbar);

  function update(mutate: (model: Query) => void) {
    const model = read();
    mutate(model);
    input.value = serializeQuery(model, user);
    sync(model);
  }

  function sync(model = read()) {
    const order = ORDERS.find((option) => option.value === model.order);
    orderValue.textContent = order ? order.label : model.order;
    orderPill.classList.toggle("dbx-active", !!model.order);

    for (const chip of ratingChips) {
      const key = chip.dataset.rating as RatingKey;
      const state = model.ratings[key];
      chip.classList.toggle("dbx-include", state === 1);
      chip.classList.toggle("dbx-exclude", state === -1);
      const label = RATINGS.find((r) => r.key === key)?.label ?? key;
      const description = `${label}: ${state === 1 ? "included" : state === -1 ? "excluded" : "any"}`;
      chip.title = `${description} (click to cycle, shift-click or right-click to exclude)`;
      chip.setAttribute("aria-label", description);
    }
    clearRatings.hidden = !Object.values(model.ratings).some(Boolean);

    dateValue.textContent = model.date ? describeDateRange(model.date) : "Any";
    datePill.classList.toggle("dbx-active", !!model.date);

    for (const button of favButtons)
      button.setAttribute("aria-pressed", String(button.dataset.fav === model.fav));

    const current = serializeQuery(model, user);
    const match =
      current &&
      kept.savedSearches.find((search) => canonical(search.query) === current);
    savedValue.textContent = match ? shownName(match) : "Saved searches";
    savedPill.classList.toggle("dbx-active", !!match);

    const withNew = news?.withNew() ?? 0;
    savedNew.hidden = !withNew;
    savedNew.textContent = withNew ? String(withNew) : "";
    // The number alone says nothing to a screen reader, nor in a tip.
    const said = `${savedValue.textContent}: ${withNew === 1 ? "1 saved search has" : `${withNew} saved searches have`} new posts`;
    if (withNew) {
      savedPill.setAttribute("aria-label", said);
      savedPill.title = said;
    } else {
      savedPill.removeAttribute("aria-label");
      savedPill.removeAttribute("title");
    }
  }

  input.addEventListener("input", () => sync());
  input.addEventListener("blur", () => sync());
  form.addEventListener("submit", () => {
    input.value = canonical(input.value);
    sync();
  });

  // "(" wraps what is selected in parentheses, or writes "()", and ")" steps
  // over a ")" that is there already.
  input.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    const { selectionStart: start, selectionEnd: end, value } = input;
    if (start === null || end === null) return;
    if (event.key === "(") {
      event.preventDefault();
      const selected = value.slice(start, end);
      input.setRangeText(`(${selected})`, start, end);
      input.setSelectionRange(start + 1, start + 1 + selected.length);
    } else if (event.key === ")" && start === end && value[start] === ")") {
      event.preventDefault();
      input.setSelectionRange(start + 1, start + 1);
    }
  });

  sync();

  return {
    sync: () => sync(),
    arrange,
    setTag(tag, negated, submit) {
      update((model) => setTag(model, tag, negated));
      if (submit) form.requestSubmit();
    },
  };
}

/** The page's main column, its search form and the form's search field. */
function searchParts() {
  const page = document.getElementById("page");
  const form = document.getElementById("search-box-form");
  const input = document.getElementById("tags");
  if (
    !page ||
    !(form instanceof HTMLFormElement) ||
    !(input instanceof HTMLInputElement)
  )
    return null;
  return { page, form, input };
}
