// What floats over Danbooru's page, as the user script draws it: a menu or a
// panel under a control of the bar (`popover`), a dialog (`openDialog`) and a
// toast (`toast`).
import { X } from "lucide";
import { type Child, h, iconButton } from "./h";

/** The one menu or panel that is open under a control of the bar. */
export const popover = {
  el: null as HTMLElement | null,
  anchor: null as HTMLElement | null,

  /** Open `build`'s content under `anchor`, or close it where it is open there. */
  toggle(anchor: HTMLElement, build: () => Child | Child[]): HTMLElement | null {
    if (this.anchor === anchor) {
      this.close();
      return null;
    }
    this.close();
    this.anchor = anchor;
    const el = h("div", { class: "dbx-popover", role: "menu" }, build());
    this.el = el;
    document.body.append(el);
    anchor.setAttribute("aria-expanded", "true");
    this.position();
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onResize);
    return el;
  },

  position(): void {
    if (!this.el || !this.anchor) return;
    const rect = this.anchor.getBoundingClientRect();
    const maxLeft = document.documentElement.clientWidth - this.el.offsetWidth - 8;
    this.el.style.left = `${Math.max(8, Math.min(rect.left, maxLeft)) + window.scrollX}px`;
    this.el.style.top = `${rect.bottom + 4 + window.scrollY}px`;
  },

  close(): void {
    if (!this.el) return;
    this.el.remove();
    this.anchor?.setAttribute("aria-expanded", "false");
    this.el = null;
    this.anchor = null;
    document.removeEventListener("pointerdown", onPointerDown, true);
    document.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("resize", onResize);
  },

  /** Its items that are shown, which the arrows go through. */
  items(): HTMLElement[] {
    return [...(this.el?.querySelectorAll<HTMLElement>(".dbx-menu-item") ?? [])].filter(
      (item) => !item.hidden,
    );
  },
};

function onPointerDown(event: PointerEvent) {
  const target = event.target as Node;
  if (!popover.el?.contains(target) && !popover.anchor?.contains(target))
    popover.close();
}

function onResize() {
  popover.close();
}

function onKeyDown(event: KeyboardEvent) {
  const { el, anchor } = popover;
  if (!el || !anchor) return;
  const focused = document.activeElement;
  const focusInside = el.contains(focused) || focused === anchor;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    popover.close();
    anchor.focus();
  } else if (
    focusInside &&
    (event.key === "ArrowDown" || event.key === "ArrowUp") &&
    !focused?.matches('input[type="date"]')
  ) {
    event.preventDefault();
    event.stopPropagation();
    const items = popover.items();
    if (!items.length) return;
    const current = items.indexOf(focused as HTMLElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next =
      current === -1
        ? step === 1
          ? 0
          : items.length - 1
        : (current + step + items.length) % items.length;
    items[next]?.focus();
  }
}

/** A dialog that is open, and how it is closed. */
export type OpenDialog = {
  dialog: HTMLDialogElement;
  close: () => void;
  requestClose: () => void;
};

/**
 * Open a modal `<dialog>`. `onRequestClose` may answer false to keep it open.
 * Danbooru's own shortcuts hear none of the keys typed in it.
 */
export function openDialog({
  title,
  body,
  footer,
  className = "",
  onRequestClose,
  onClose,
}: {
  title: string;
  body: Child | Child[];
  footer?: Child | Child[];
  className?: string;
  onRequestClose?: () => boolean;
  onClose?: () => void;
}): OpenDialog {
  popover.close();
  const requestClose = () => {
    if (!onRequestClose || onRequestClose()) dialog.close();
  };
  const dialog = h("dialog", { class: `dbx-dialog ${className}`.trim() }, [
    h("div", { class: "dbx-dialog-title" }, [
      h("span", { text: title }),
      iconButton(X, "Close", requestClose),
    ]),
    h("div", { class: "dbx-dialog-body" }, body),
    footer ? h("div", { class: "dbx-dialog-footer" }, footer) : null,
  ]);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    requestClose();
  });
  dialog.addEventListener("close", () => {
    dialog.remove();
    onClose?.();
  });
  dialog.addEventListener("mousedown", (event) => {
    if (event.target === dialog) requestClose();
  });
  dialog.addEventListener("keydown", (event) => event.stopPropagation());
  document.body.append(dialog);
  dialog.showModal();
  return { dialog, close: () => dialog.close(), requestClose };
}

/**
 * Say something for a moment at the foot of the page, or of the dialog that
 * is open: two seconds, or four for what went wrong.
 */
export function toast(message: string, type: "info" | "error" = "info"): void {
  const host =
    [...document.querySelectorAll("dialog.dbx-dialog[open]")].pop() ?? document.body;
  const el = h("div", {
    class: `dbx-toast dbx-toast-${type}`,
    role: "status",
    text: message,
  });
  host.append(el);
  requestAnimationFrame(() => el.classList.add("dbx-show"));
  setTimeout(
    () => {
      el.classList.remove("dbx-show");
      setTimeout(() => el.remove(), 250);
    },
    type === "error" ? 4000 : 2000,
  );
}
