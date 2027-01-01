// What floats over Danbooru's page, as the user script draws it: a menu or a
// panel under a control of the bar (`popover`), a dialog (`openDialog`) and a
// toast (`toast`).
import { X } from "lucide";
import { openModal } from "@/page/dialog";
import { stayOf } from "@/page/toast";
import { type Child, h, iconButton } from "./h";

/** The one menu or panel that is open under a control of the bar. */
export const popover = {
  el: null as HTMLElement | null,
  anchor: null as HTMLElement | null,
  /** What is to be done once it is closed, however that comes about. */
  closed: undefined as (() => void) | undefined,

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
    const closed = this.closed;
    this.closed = undefined;
    closed?.();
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

/** Whether one of the tool's dialogs is open. */
export const dialogIsOpen = () =>
  document.querySelector("dialog.dbx-dialog[open]") !== null;

/**
 * Open a modal `<dialog>` (`openModal` of `src/page/dialog.ts`) in the tool's
 * look. `onRequestClose` may answer false to keep it open. Danbooru's own
 * shortcuts hear none of the keys typed in it.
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
    if (!onRequestClose || onRequestClose()) modal.close();
  };
  const modal = openModal({
    className: `dbx-dialog ${className}`.trim(),
    children: [
      h("div", { class: "dbx-dialog-title" }, [
        h("span", { text: title }),
        iconButton(X, "Close", requestClose),
      ]),
      h("div", { class: "dbx-dialog-body" }, body),
      footer ? h("div", { class: "dbx-dialog-footer" }, footer) : null,
    ],
    onRequestClose: requestClose,
    onClose,
  });
  return { dialog: modal.dialog, close: modal.close, requestClose };
}

/**
 * A toast that says each step of what is under way, then how it ended, in
 * one place, and stays for longer than `toast` does: the sentences of a share
 * (#76) take a moment to read. Those that are up at once stand one above the
 * other (`.dbx-toasts`), the newest at the foot, so that a share asked while
 * one is under way hides nothing of what the one before says.
 */
export function stepToast(): {
  step(message: string): void;
  end(message: string, type?: "info" | "error"): void;
} {
  const el = h("div", { class: "dbx-toast dbx-toast-info", role: "status" });
  const show = (message: string) => {
    el.textContent = message;
    if (el.isConnected) return;
    const host =
      [...document.querySelectorAll("dialog.dbx-dialog[open]")].pop() ?? document.body;
    toastStack(host).append(el);
    requestAnimationFrame(() => el.classList.add("dbx-show"));
  };
  return {
    step: show,
    end(message, type = "info") {
      show(message);
      el.classList.toggle("dbx-toast-error", type === "error");
      el.classList.toggle("dbx-toast-info", type !== "error");
      setTimeout(
        () => {
          el.classList.remove("dbx-show");
          setTimeout(() => {
            const stack = el.parentElement;
            el.remove();
            if (stack && !stack.childElementCount) stack.remove();
          }, 250);
        },
        stayOf(message, type === "error"),
      );
    },
  };
}

/** The stack of step toasts in `host`, made where there is none. */
function toastStack(host: Element): Element {
  const there = [...host.children].find((child) =>
    child.classList.contains("dbx-toasts"),
  );
  if (there) return there;
  const stack = h("div", { class: "dbx-toasts" });
  host.append(stack);
  return stack;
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
