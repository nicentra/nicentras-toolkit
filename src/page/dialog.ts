// A modal dialog in a site's page, as a tool draws one: what every tool's
// dialog does, whatever it looks like. Its look (its class and what is in it)
// is the tool's.
import type { Child } from "./h";

/** A dialog that is open, and how it is closed. */
export type Modal = {
  dialog: HTMLDialogElement;
  /** Close it, whatever it would say. */
  close: () => void;
};

/**
 * Open `children` in a modal `<dialog>` of the tool's class, over the page.
 * Escape and a press beside it (on its backdrop) ask it to close
 * (`onRequestClose`), which the tool answers; it is taken out of the page
 * once it is closed (`onClose`). The site's own shortcuts hear none of the
 * keys typed in it.
 */
export function openModal({
  className,
  children,
  label,
  onRequestClose,
  onClose,
}: {
  className: string;
  children: Child | readonly Child[];
  /** The id of what names it, its title. */
  label?: string;
  onRequestClose: () => void;
  onClose?: () => void;
}): Modal {
  const dialog = document.createElement("dialog");
  dialog.className = className;
  if (label) dialog.setAttribute("aria-labelledby", label);
  for (const child of ([] as Child[]).concat(children))
    if (child !== null && child !== undefined && child !== false) dialog.append(child);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    onRequestClose();
  });
  dialog.addEventListener("close", () => {
    dialog.remove();
    onClose?.();
  });
  dialog.addEventListener("mousedown", (event) => {
    if (event.target === dialog) onRequestClose();
  });
  dialog.addEventListener("keydown", (event) => event.stopPropagation());
  document.body.append(dialog);
  dialog.showModal();
  return { dialog, close: () => dialog.close() };
}
