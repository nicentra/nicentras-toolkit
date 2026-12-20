// The user script's suggestions under a text field: what is typed is looked
// for a quarter of a second after the last key, once it is two characters
// long; the arrows go through what is offered, Enter takes it (or, with
// nothing chosen, what was typed), Escape closes the list and leaves the
// dialog open. It is a combobox to a screen reader.
import { h } from "@/page/h";

/** What is offered: a value, and whether it is one of the owner's list. */
export type Suggestion = { value: string; saved: boolean };

let lists = 0;

/**
 * `input` with a list of suggestions under it, in a wrapper that takes its
 * place. `fetchItems` gives what is offered for what is typed; `onPick` is
 * given what is taken.
 */
export function autocomplete(
  input: HTMLInputElement,
  fetchItems: (typed: string) => Promise<Suggestion[]>,
  onPick: (value: string) => void,
): HTMLSpanElement {
  const id = `nexh_ac_${++lists}`;
  const list = h("div", { class: "nexh-ac-list", id, role: "listbox", hidden: true });
  list.style.background = getComputedStyle(document.body).backgroundColor;
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", id);
  input.setAttribute("aria-expanded", "false");
  const wrap = h("span", { class: "nexh-ac" }, [input, list]);

  let items: Suggestion[] = [];
  let active = -1;
  // Which asking is the latest: an older answer that comes later is not shown.
  let asking = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const options = () => [...list.children] as HTMLElement[];

  function hide() {
    list.hidden = true;
    active = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function highlight(at: number) {
    active = at;
    options().forEach((option, other) => {
      option.classList.toggle("active", other === at);
      option.setAttribute("aria-selected", String(other === at));
    });
    const chosen = options()[at];
    if (!chosen) return;
    input.setAttribute("aria-activedescendant", chosen.id);
    chosen.scrollIntoView?.({ block: "nearest" });
  }

  function show(next: Suggestion[]) {
    items = next;
    list.replaceChildren(
      ...items.map((item, at) =>
        h(
          "div",
          {
            class: "nexh-ac-item",
            id: `${id}_${at}`,
            role: "option",
            "aria-selected": "false",
            on: {
              mousedown: (event) => {
                event.preventDefault();
                pick(item.value);
              },
              mouseenter: () => highlight(at),
            },
          },
          [
            item.value,
            item.saved ? h("span", { class: "nexh-tag-count", text: " saved" }) : null,
          ],
        ),
      ),
    );
    if (!items.length) {
      hide();
      return;
    }
    list.hidden = false;
    active = -1;
    input.setAttribute("aria-expanded", "true");
    input.removeAttribute("aria-activedescendant");
  }

  function pick(value: string) {
    hide();
    asking++;
    input.value = "";
    if (value) onPick(value);
  }

  input.addEventListener("input", () => {
    clearTimeout(timer);
    const typed = input.value.trim();
    if (typed.length < 2) {
      asking++;
      hide();
      return;
    }
    timer = setTimeout(() => {
      const mine = ++asking;
      void fetchItems(typed).then((next) => {
        if (mine === asking) show(next);
      });
    }, 250);
  });

  input.addEventListener("keydown", (event) => {
    const open = !list.hidden;
    if (event.key === "ArrowDown" && open) {
      event.preventDefault();
      highlight((active + 1) % items.length);
    } else if (event.key === "ArrowUp" && open) {
      event.preventDefault();
      highlight((active - 1 + items.length) % items.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const chosen = open && active >= 0 ? items[active] : undefined;
      pick(chosen ? chosen.value : input.value.trim());
    } else if (event.key === "Escape" && open) {
      // The list closes, and the dialog stays open.
      event.preventDefault();
      event.stopPropagation();
      hide();
    }
  });

  input.addEventListener("blur", hide);
  return wrap;
}
