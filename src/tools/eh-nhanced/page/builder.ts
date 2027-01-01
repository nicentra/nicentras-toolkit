// The user script's query builder: a dialog that builds the search from the
// owner's lists, an artist and the content tags, formats and languages, each
// included, optional (~) or excluded, and counts what the site allows, then
// writes the query into the search field. It is drawn in the site's look: the
// page's own colours, its buttons and its fields.
//
// What it shows of the lists, the scores and the options is what the page
// holds (`kept.ts`), and is drawn again where that changes while it is open.
import { openModal } from "@/page/dialog";
import { type Child, h } from "@/page/h";
import {
  entriesOf,
  type Entry,
  type ListName,
  normalizeEntry,
  scoreOf,
  withAdded,
} from "../lists";
import {
  buildQuery,
  CONTENT_COLUMNS,
  countQuery,
  LIMITS,
  type Mode,
  MODES,
  type Namespace,
  parseQuery,
  type QueryState,
  type QueryTag,
  tagKey,
} from "../query";
import { autocomplete, type Suggestion } from "./autocomplete";
import type { Kept } from "./kept";
import {
  flashInvalid,
  say,
  section,
  siteButton,
  smallButton,
  textField,
} from "./parts";

/** What the builder is given. */
export type BuilderParts = {
  /** The site's search field, which it reads and writes. */
  field: HTMLInputElement;
  form: HTMLFormElement;
  kept: Kept;
  /** The artists the site suggests for what is typed, in its order. */
  suggest: (typed: string) => Promise<string[]>;
};

/** What a section draws again, and what it stops listening to once the dialog is closed. */
type Part = { el: HTMLElement; render: () => void };

/** Open the builder over the page, with the search the field holds. */
export function openQueryBuilder({ field, form, kept, suggest }: BuilderParts): void {
  const state = parseQuery(field.value);
  const updates: (() => void)[] = [];
  const notify = () => {
    for (const update of updates) update();
  };

  const parts: Part[] = [
    artistSection(state, kept, suggest, notify),
    tagSection(state.content, kept, notify, {
      title: "Content",
      list: "content",
      columns: CONTENT_COLUMNS,
      withFilter: true,
      placeholder: "Add: f:stockings, tag:rimjob, ...",
      invalid: "Expected a namespaced tag like f:stockings or tag:rimjob.",
    }),
    tagSection(state.format, kept, notify, {
      title: "Format",
      list: "formats",
      placeholder: "Add: artbook, full color, ...",
      invalid: "Expected a format tag like artbook or o:artbook.",
    }),
    tagSection(state.language, kept, notify, {
      title: "Language",
      list: "languages",
      placeholder: "Add: korean, rewrite, ...",
      invalid: "Expected a language tag like korean or l:korean.",
    }),
  ];

  const preview = h("div", { class: "nexh-preview", "aria-label": "The query" });
  const characters = h("span", { class: "nexh-counter" });
  const inclusions = h("span", { class: "nexh-counter" });
  const exclusions = h("span", { class: "nexh-counter" });
  updates.push(() => {
    const query = buildQuery(state);
    preview.textContent = query || "(empty)";
    const counted = countQuery(query);
    count(
      characters,
      `${counted.characters}/${LIMITS.characters} chars`,
      counted.characters > LIMITS.characters,
    );
    count(
      inclusions,
      `inclusions ${counted.inclusions}/${LIMITS.inclusions}`,
      counted.inclusions > LIMITS.inclusions,
    );
    count(
      exclusions,
      `exclusions ${counted.exclusions}/${LIMITS.exclusions}`,
      counted.exclusions > LIMITS.exclusions,
    );
  });

  const apply = () => {
    field.value = buildQuery(state);
  };
  const stop = kept.onChange(() => {
    for (const part of parts) part.render();
  });

  const cs = getComputedStyle(document.body);
  const modal = openModal({
    className: "nexh-dialog",
    label: "nexh_title",
    children: [
      h("h2", { id: "nexh_title", text: "EH nHanced Query Builder" }),
      ...parts.map((part) => part.el),
      preview,
      h("div", { class: "nexh-counters", "aria-live": "polite" }, [
        characters,
        inclusions,
        exclusions,
      ]),
      h("div", { class: "nexh-footer-btns" }, [
        siteButton("Cancel", () => modal.close()),
        siteButton("Apply", () => {
          apply();
          modal.close();
        }),
        siteButton("Apply & Search", () => {
          apply();
          modal.close();
          const search = form.querySelector<HTMLInputElement>('input[type="submit"]');
          if (search) search.click();
          else form.submit();
        }),
      ]),
    ],
    onRequestClose: () => modal.close(),
    onClose: stop,
  });
  modal.dialog.id = "nexh_panel";
  modal.dialog.style.background = cs.backgroundColor || "#fff";
  modal.dialog.style.color = cs.color || "#000";
  modal.dialog.style.border = `1px solid ${cs.color || "#000"}`;

  notify();
}

/** A counter's words, in the colour of a warning past the site's limit. */
function count(counter: HTMLElement, words: string, over: boolean) {
  counter.textContent = words;
  counter.classList.toggle("warn", over);
}

// ---- The artist --------------------------------------------------------

function artistSection(
  state: QueryState,
  kept: Kept,
  suggest: (typed: string) => Promise<string[]>,
  notify: () => void,
): Part {
  const choice = h("span");
  const hint = h("div");

  const free = textField("Other artist…", "nexh-artist-input");
  const field = autocomplete(
    free,
    async (typed) => {
      const lower = typed.toLowerCase();
      const saved = artists()
        .map((entry) => entry.value)
        .filter((value) => value.toLowerCase().includes(lower));
      let remote: string[] = [];
      try {
        remote = await suggest(typed);
      } catch {
        // Offline, or the API changed: the list alone is offered.
      }
      const savedKeys = new Set(saved.map((value) => value.toLowerCase()));
      return [
        ...saved.map((value): Suggestion => ({ value, saved: true })),
        ...remote
          .filter((value) => !savedKeys.has(value.toLowerCase()))
          .map((value): Suggestion => ({ value, saved: false })),
      ].slice(0, 15);
    },
    (value) => {
      const entry = normalizeEntry("artists", value);
      if (!entry) return;
      state.artist = { value: entry.value };
      render();
      notify();
    },
  );

  const artists = () =>
    entriesOf("artists", kept.now.artists).toSorted((a, b) =>
      a.value.localeCompare(b.value),
    );

  function render() {
    const listed = artists();
    const current = state.artist;
    const known =
      current && listed.find((entry) => entry.key === tagKey("a", current.value));
    const select = h(
      "select",
      {
        "aria-label": "Artist",
        on: {
          change: () => {
            const value = select.value;
            if (value === NONE) state.artist = null;
            else if (value !== KEEP) state.artist = { value };
            notify();
          },
        },
      },
      [
        h("option", { value: NONE, text: "(none)" }),
        current && !known
          ? h("option", { value: KEEP, text: `(keep unlisted: ${current.value})` })
          : null,
        ...listed.map((entry) =>
          h("option", { value: entry.value, text: entry.value }),
        ),
      ],
    );
    select.value = !current ? NONE : known ? known.value : KEEP;
    choice.replaceChildren(select);

    hint.replaceChildren();
    hint.className = current && !known ? "nexh-hint" : "";
    if (current && !known) {
      hint.append(
        "The current artist tag is not in your list; it will be kept unless you pick another. ",
        siteButton(`Save "${current.value}" to artist list`, () => {
          void keepAdded(kept, "artists", [current.value]);
        }),
      );
    }
  }

  const el = section(
    "Artist",
    [
      smallButton("clear", "Remove the artist from the query", () => {
        state.artist = null;
        render();
        notify();
      }),
    ],
    [h("div", { class: "nexh-inline-row" }, [choice, field]), hint],
  );
  render();
  return { el, render };
}

/** The choices of the artist that are no artist. */
const NONE = "__none__";
const KEEP = "__keep__";

// ---- The tags: content, formats, languages -----------------------------

/** An entry of a section's rows: of the list (`known`), or only of the query or typed here. */
type Row = Entry & { known: boolean; count: number };

function tagSection(
  tags: Map<string, QueryTag>,
  kept: Kept,
  notify: () => void,
  {
    title,
    list,
    columns,
    withFilter = false,
    placeholder,
    invalid,
  }: {
    title: string;
    list: ListName;
    /** The columns by namespace; without them, the rows flow through the same grid. */
    columns?: readonly { title: string; namespaces: readonly Namespace[] }[];
    withFilter?: boolean;
    placeholder: string;
    /** Why what was typed was refused. */
    invalid: string;
  },
): Part {
  const filter = withFilter ? textField("Filter") : null;
  // Where typing is the likeliest next thing. Without it the dialog opens with
  // the focus on its first button, which takes the artist out of the query.
  filter?.setAttribute("autofocus", "");
  const custom = textField(placeholder);
  const grid = h("div", { class: `nexh-tag-cols${columns ? "" : " flat"}` });
  // The entries typed here that the list does not have, while the dialog is open.
  const typed: Entry[] = [];

  const toggled = () => {
    render();
    notify();
  };

  /** The rows: the list's, then what the query has and the list does not, then what was typed. */
  function rows(): Row[] {
    const seen = new Set<string>();
    const out: Row[] = [];
    const add = (entry: Entry | null, known: boolean) => {
      if (!entry || seen.has(entry.key)) return;
      seen.add(entry.key);
      out.push({ ...entry, known, count: scoreOf(kept.now.counts, entry.key) });
    };
    for (const entry of entriesOf(list, kept.now[list])) add(entry, true);
    for (const tag of tags.values())
      add(normalizeEntry(list, `${tag.ns}:${tag.value}`), false);
    for (const entry of typed) add(entry, false);
    return out;
  }

  /**
   * The tags chosen first (+, then ~, then −, each by name), then the others
   * by how often they were searched, where the options say so, and by name.
   */
  function compare(a: Row, b: Row): number {
    const rank = (row: Row) => {
      const tag = tags.get(row.key);
      return tag ? MODES.indexOf(tag.mode) : MODES.length;
    };
    const [ra, rb] = [rank(a), rank(b)];
    if (ra !== rb) return ra - rb;
    if (ra === MODES.length && kept.now.options.scoreSorting && a.count !== b.count)
      return b.count - a.count;
    return a.value.localeCompare(b.value);
  }

  function render() {
    const scrolls = [...grid.querySelectorAll(".nexh-tag-list")].map(
      (el) => el.scrollTop,
    );
    const looked = filter ? filter.value.trim().toLowerCase() : "";
    const shown = rows()
      .filter(
        (row) => !looked || `${row.ns}:${row.value}`.toLowerCase().includes(looked),
      )
      .toSorted(compare);
    const save = (row: Row) => void keepAdded(kept, list, [`${row.ns}:${row.value}`]);

    if (!columns) {
      grid.replaceChildren(
        ...shown.map((row) => tagRow(tags, row, toggled, false, save)),
      );
      return;
    }
    grid.replaceChildren(
      ...columns.map((column) =>
        h("div", {}, [
          h("div", { class: "nexh-col-title", text: column.title }),
          h(
            "div",
            { class: "nexh-tag-list", role: "group", "aria-label": column.title },
            shown
              .filter((row) => column.namespaces.includes(row.ns))
              .map((row) =>
                tagRow(tags, row, toggled, column.namespaces.length > 1, save),
              ),
          ),
        ]),
      ),
    );
    grid.querySelectorAll(".nexh-tag-list").forEach((el, at) => {
      el.scrollTop = scrolls[at] ?? 0;
    });
  }

  /** What is typed, separated by commas; a leading - or ~ gives a tag's mode. */
  function addTyped() {
    const raws = custom.value
      .split(",")
      .map((raw) => raw.trim())
      .filter(Boolean);
    if (!raws.length) return;
    const read = raws.map((raw) => ({ raw, entry: normalizeEntry(list, raw) }));
    if (read.some(({ entry }) => !entry)) {
      flashInvalid(custom, invalid);
      return;
    }
    for (const { raw, entry } of read) {
      if (!entry) continue;
      typed.push(entry);
      if (!tags.has(entry.key))
        tags.set(entry.key, { ns: entry.ns, value: entry.value, mode: modeOf(raw) });
    }
    custom.value = "";
    render();
    notify();
  }

  custom.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addTyped();
    }
  });
  filter?.addEventListener("input", render);

  const el = section(
    title,
    [
      smallButton(
        "clear",
        `Remove all ${title.toLowerCase()} tags from the query`,
        () => {
          tags.clear();
          render();
          notify();
        },
      ),
    ],
    [
      h("div", { class: "nexh-filter-row" }, [
        filter,
        custom,
        siteButton("Add", addTyped),
      ]),
      grid,
    ],
  );
  render();
  return { el, render };
}

/** The mode a tag typed with its sign is added in. */
const modeOf = (raw: string): Mode =>
  raw.startsWith("-") ? "-" : raw.startsWith("~") ? "~" : "+";

/** The words of each mode's button, for whoever cannot see its sign. */
const MODE_WORDS: Record<Mode, [sign: string, words: string, active: string]> = {
  "+": ["+", "Include", "active-pos"],
  "~": ["~", "Optional", "active-or"],
  // A minus sign, as the script draws it.
  "-": ["\u2212", "Exclude", "active-neg"],
};

/** A row of a tag: its three buttons, its name, Save where the list lacks it, and its score. */
function tagRow(
  tags: Map<string, QueryTag>,
  row: Row,
  onToggle: () => void,
  showNs: boolean,
  onSave: (row: Row) => void,
): HTMLElement {
  const name = `${row.ns}:${row.value}`;
  const current = tags.get(row.key);
  const toggle = (mode: Mode) => {
    if (current?.mode === mode) tags.delete(row.key);
    else if (current) current.mode = mode;
    else tags.set(row.key, { ns: row.ns, value: row.value, mode });
    onToggle();
  };
  const buttons: Child[] = MODES.map((mode) => {
    const [sign, words, active] = MODE_WORDS[mode];
    const on = current?.mode === mode;
    return h("button", {
      type: "button",
      class: `nexh-tag-btn${on ? ` ${active}` : ""}`,
      text: sign,
      title: `${words} ${name}`,
      "aria-label": `${words} ${name}`,
      "aria-pressed": String(on),
      on: { click: () => toggle(mode) },
    });
  });
  return h("div", { class: "nexh-row" }, [
    ...buttons,
    h("span", {
      class: `nexh-tag-label${row.known ? "" : " unknown"}`,
      text: showNs ? name : row.value,
      title: name + (row.count ? ` (searched ${row.count}x)` : ""),
    }),
    row.known
      ? null
      : smallButton("save", `Save ${name} to your list`, () => onSave(row)),
    row.count ? h("span", { class: "nexh-tag-count", text: String(row.count) }) : null,
  ]);
}

/** Add to a list, as the page holds it and as it is kept, and say where it could not be kept. */
async function keepAdded(kept: Kept, list: ListName, items: string[]): Promise<void> {
  const { list: next, added } = withAdded(list, kept.now[list], items);
  if (!added) return;
  try {
    await kept.keep({ [list]: next });
  } catch {
    say("The list could not be kept.", "error");
  }
}
