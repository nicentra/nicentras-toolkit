// The small parts the user script builds its dialog from, made with `h()`:
// the site's own buttons (`<input type="button">`, which E-Hentai's style
// sheet draws), the script's small and toggle buttons, a section with its
// title and its actions, and a toast.
import { ArrowDownToLine, type IconNode } from "lucide";
import { type Child, h, iconElement } from "@/page/h";

/** An icon of lucide's, in the size of the text it stands in. */
export const icon = (node: IconNode) => iconElement(node, "nexh-icon");

/**
 * A button in the site's look. Its words are its `value` attribute, which
 * names it, as the site writes its own.
 */
export function siteButton(
  label: string,
  onClick: () => void,
  id?: string,
): HTMLInputElement {
  const button = h("input", { type: "button", id, on: { click: onClick } });
  button.setAttribute("value", label);
  return button;
}

/** A button that sends a torrent, or a gallery's, to Transmission: what it sends is its name. */
export function sendButton(what: string): HTMLButtonElement {
  return h(
    "button",
    {
      type: "button",
      class: "nexh-send",
      title: "Send to Transmission",
      "aria-label": `Send ${what} to Transmission`,
    },
    icon(ArrowDownToLine),
  );
}

/** Draw a dialog in the page's own colours, its body's. */
export function dress(dialog: HTMLDialogElement): void {
  const cs = getComputedStyle(document.body);
  dialog.style.background = cs.backgroundColor || "#fff";
  dialog.style.color = cs.color || "#000";
  dialog.style.border = `1px solid ${cs.color || "#000"}`;
}

/** A small button of the script's: a word, with what it does as its tip. */
export function smallButton(
  label: string,
  title: string,
  onClick: () => void,
): HTMLButtonElement {
  return h("button", {
    type: "button",
    class: "nexh-small-btn",
    text: label,
    title,
    on: { click: onClick },
  });
}

/** A text field of the site's, with what it is for as its placeholder and its name. */
export function textField(placeholder: string, className?: string): HTMLInputElement {
  return h("input", {
    type: "text",
    class: className,
    placeholder,
    "aria-label": placeholder,
    autocomplete: "off",
  });
}

let sections = 0;

/**
 * A section of the dialog: its title, centred, with small buttons at the
 * right of it. It is a group named by its title.
 */
export function section(
  title: string,
  actions: readonly Child[] = [],
  children: readonly Child[] = [],
): HTMLDivElement {
  const id = `nexh_section_${++sections}`;
  return h("div", { class: "nexh-section", role: "group", "aria-labelledby": id }, [
    h("div", { class: "nexh-section-head" }, [
      h("h3", { id, text: title }),
      actions.length ? h("div", { class: "nexh-head-actions" }, actions) : null,
    ]),
    ...children,
  ]);
}

/**
 * Show for a moment that what was typed into `input` was refused, and why,
 * as the script does: a red outline, and the reason as its tip. The reason
 * is its description too, for a screen reader, and is said as it comes.
 */
export function flashInvalid(input: HTMLInputElement, reason: string): void {
  input.title = reason;
  input.setAttribute("aria-invalid", "true");
  input.classList.add("nexh-invalid");
  say(reason, "error");
  setTimeout(() => {
    input.classList.remove("nexh-invalid");
    input.removeAttribute("aria-invalid");
  }, 1200);
}

/**
 * Say something for a moment at the foot of the page, or of the dialog that
 * is open: two seconds, or four for what went wrong.
 */
export function say(message: string, type: "info" | "error" = "info"): void {
  const host = document.querySelector("dialog#nexh_panel[open]") ?? document.body;
  const toast = h("div", {
    class: `nexh-toast nexh-toast-${type}`,
    role: type === "error" ? "alert" : "status",
    text: message,
  });
  // In the page's colours, as the dialog is.
  const cs = getComputedStyle(document.body);
  toast.style.background = cs.backgroundColor;
  toast.style.color = cs.color;
  host.append(toast);
  requestAnimationFrame(() => toast.classList.add("nexh-show"));
  setTimeout(
    () => {
      toast.classList.remove("nexh-show");
      setTimeout(() => toast.remove(), 250);
    },
    type === "error" ? 4000 : 2000,
  );
}
