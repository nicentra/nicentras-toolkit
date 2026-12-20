"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "lucide-react";
import * as React from "react";
import { Button } from "@/ui/button";
import { ScrollArea } from "@/ui/scroll-area";
import { cn } from "@/ui/utils";

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({ className, ...props }: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/60 duration-200 supports-backdrop-filter:backdrop-blur-md data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className,
      )}
      {...props}
    />
  );
}

/** Children with what fragments hold in their place, each with a key. */
function flat(children: React.ReactNode, within = ""): React.ReactNode[] {
  return React.Children.toArray(children).flatMap((part) => {
    if (!React.isValidElement<{ children?: React.ReactNode }>(part)) return [part];
    const key = `${within}${part.key}`;
    if (part.type === React.Fragment) return flat(part.props.children, key);
    return [within ? React.cloneElement(part, { key }) : part];
  });
}

/**
 * A dialog's parts as it lays them out: what is between its header and its
 * footer goes into one `DialogBody`, which scrolls, so that the header and
 * the footer stay in sight however much is between them. What follows the
 * footer stays below it. A form that holds the whole dialog is laid out the
 * same. Where neither a header nor a footer is among them (a component that
 * renders the parts itself), they are left as they are; such a component
 * puts its middle into a `DialogBody` itself, and without one the whole
 * dialog scrolls, so that nothing is ever cut off.
 */
function laidOut(children: React.ReactNode): React.ReactNode {
  const parts = flat(children);
  const [only] = parts;
  if (
    parts.length === 1 &&
    React.isValidElement<React.ComponentProps<"form">>(only) &&
    only.type === "form"
  ) {
    return React.cloneElement(only, {
      className: cn(only.props.className, "flex min-h-0 flex-col gap-4"),
      children: laidOut(only.props.children),
    });
  }
  const is = (part: unknown, type: unknown) =>
    React.isValidElement(part) && part.type === type;
  let start = 0;
  while (start < parts.length && is(parts[start], DialogHeader)) start++;
  // The footer, and whatever a dialog puts after it, stay below the middle.
  const footer = parts.findIndex((part, at) => at >= start && is(part, DialogFooter));
  const end = footer === -1 ? parts.length : footer;
  if (start === 0 && end === parts.length) return children;
  const middle = parts.slice(start, end);
  if (middle.length === 0 || (middle.length === 1 && is(middle[0], DialogBody))) {
    return parts;
  }
  return [
    ...parts.slice(0, start),
    <DialogBody key="dialog-body">{middle}</DialogBody>,
    ...parts.slice(end),
  ];
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean;
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-2xl border border-line bg-popover p-5 text-sm text-popover-foreground shadow-float-lg duration-200 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className,
        )}
        {...props}
      >
        {laidOut(children)}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-3 right-3"
                size="icon-sm"
              />
            }
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex shrink-0 flex-col gap-2", className)}
      {...props}
    />
  );
}

/**
 * What is between a dialog's header and its footer. It takes the room the
 * window leaves them and scrolls, its edges fading where there is more; the
 * dialog puts its middle into one by itself (`laidOut`). One whose middle
 * has a list that scrolls of its own says `scrolls={false}`, and gives the
 * list `ScrollArea` and `min-h-0`, so that a dialog has one scrolling area
 * and not one inside another. `className` lays out what it holds.
 */
function DialogBody({
  className,
  scrolls = true,
  children,
  ...props
}: React.ComponentProps<"div"> & { scrolls?: boolean }) {
  if (!scrolls) {
    return (
      <div
        data-slot="dialog-body"
        className={cn("flex min-h-0 flex-col gap-4", className)}
        {...props}
      >
        {children}
      </div>
    );
  }
  return (
    // Out to the dialog's sides, so that the scrollbar is at its edge, and a
    // little above and below, for the fields' focus rings. Its one column is
    // no wider than the dialog: a column of a grid is otherwise as wide as
    // its widest line at least, and a line that is cut short with an
    // ellipsis would make it as wide as all of that line (#420).
    <ScrollArea
      data-slot="dialog-body"
      className="-mx-5 -my-1 min-h-0 px-5"
      contentClassName={cn("grid grid-cols-[minmax(0,1fr)] gap-4 py-1", className)}
      {...props}
    >
      {children}
    </ScrollArea>
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-5 -mb-5 flex shrink-0 flex-col-reverse gap-2 rounded-b-2xl border-t border-line-soft bg-tint-1 px-5 py-4 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          Close
        </DialogPrimitive.Close>
      )}
    </div>
  );
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-base leading-none font-semibold tracking-tight", className)}
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
