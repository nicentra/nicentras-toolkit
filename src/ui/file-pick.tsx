import { type ReactNode, useRef } from "react";

/**
 * A file picked from the system's dialog: a file input out of sight, which
 * the control `children` draw opens (`open`), as a button does. Each file
 * picked is handed on, the same one picked again as well.
 */
export function FilePick({
  accept,
  id,
  label,
  onPick,
  children,
}: {
  /** What the dialog offers, as an input's `accept`: `.txt,text/plain`. */
  accept: string;
  /** The input's id, which a label's `htmlFor` names. */
  id?: string;
  /** What the input is called where no label names it. */
  label?: string;
  onPick: (file: File) => void;
  children: (open: () => void) => ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        id={id}
        type="file"
        accept={accept}
        onChange={(e) => {
          const file = e.target.files?.[0];
          // So that picking the same file again is a change again.
          e.target.value = "";
          if (file) onPick(file);
        }}
        aria-label={label}
        className="sr-only"
        tabIndex={-1}
      />
      {/* oxlint-disable-next-line react-hooks/refs -- the picker is opened on a click, never while rendering */}
      {children(() => input.current?.click())}
    </>
  );
}
