/**
 * Arranging a page's items by hand (#752): the Dashboard's cards and the
 * sidebar's entries. Each item has a handle, a button, which is dragged with
 * the pointer or moved with the keys, and a switch that hides or shows it.
 *
 * With the keys, while a handle has the focus, Up and Left move its item one
 * place earlier, Down and Right one place later, Home and End to the first
 * and the last place; the focus stays on the handle as it moves, and a live
 * region says where it went ("Tags, place 4 of 9").
 *
 * With the pointer, a handle that is pressed and moved lifts its item, which
 * follows the pointer; a line shows where it would land, which is worked out
 * from the items' boxes as they were when it was lifted (`landingAt` of
 * `lib/arrangement.ts`), so that nothing moves under the pointer while it is
 * dragged. Letting go puts it there; Escape, or the system taking the pointer
 * away, puts it back. The handle holds the pointer (pointer capture), so a
 * drag that leaves the sidebar still ends where it is let go.
 *
 * An item that changes its place slides there, from where it was, but not
 * where the system asks for less motion.
 */
import { GripVertical } from "lucide-react";
import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useInsertionEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { type Box, type Landing, landingAt, type Point } from "@/ui/arrangement";
import { Button } from "@/ui/button";
import { lessMotion } from "@/ui/hooks";
import { Switch } from "@/ui/switch";
import { Tip } from "@/ui/tip";
import { cn } from "@/ui/utils";

/** How far the pointer has to go before a press lifts the item, in pixels. */
const SLACK = 4;
/** How near the window's edge a drag has the page scroll, in pixels. */
const EDGE = 48;
/** How fast the page scrolls at the very edge, in pixels a second, and how
 * much of that each pixel into the edge adds. */
const FASTEST = 1400;
const PER_PIXEL = 35;
/** The longest a frame is taken to have lasted, in milliseconds. */
const LONGEST_FRAME = 100;
/** How long an item takes to slide to its new place, in milliseconds. */
const SLIDE = 200;

/**
 * The line beside the box an item lands beside, in the room between two
 * items, in the window: none where it lands where it was.
 */
function lineAt(state: Drag<string>, landing: Landing, shift: Point, gap: number) {
  const box = state.boxes[landing.beside];
  if (landing.place === state.from || !box) return null;
  const half = gap / 2;
  return landing.inRow
    ? {
        left: (landing.after ? box.right + half : box.left - half) - shift.x - 1.5,
        top: box.top - shift.y,
        width: 3,
        height: box.bottom - box.top,
      }
    : {
        left: box.left - shift.x,
        top: (landing.after ? box.bottom + half : box.top - half) - shift.y - 1.5,
        width: box.right - box.left,
        height: 3,
      };
}

/** What a drag needs from one event to the next. None of it is drawn. */
interface Drag<Id extends string> {
  id: Id;
  pointer: number;
  /** The item's place when it was lifted. */
  from: number;
  /** Where the press was, in the drag's frame of reference. */
  start: Point;
  /** Where the pointer is, in the window. */
  at: Point;
  /** Every item's box when the press was, in the drag's frame of reference. */
  boxes: Box[];
  /** Whether it has gone far enough to lift the item. */
  going: boolean;
  frame: number;
  lastFrame: number;
}

/** The item that is lifted, as it is drawn. */
interface Lift<Id extends string> {
  id: Id;
  /** How far it is from its place. */
  dx: number;
  dy: number;
  /** Where the line is drawn that says where it lands; null for no move. */
  line: LineAt | null;
}

/** Where the line that shows where a lifted item lands is drawn, in the window. */
export interface LineAt {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Arranging<Id extends string> {
  /** The element of an item, which is measured and moved. */
  itemRef: (id: Id) => (element: HTMLElement | null) => void;
  /** What an item's element is drawn with: moved along while it is lifted. */
  itemStyle: (id: Id) => CSSProperties | undefined;
  /** What an item's handle is given. */
  handleProps: (id: Id) => {
    ref: (element: HTMLElement | null) => void;
    onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void;
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void;
    onLostPointerCapture: (event: ReactPointerEvent<HTMLElement>) => void;
  };
  /** The item that is lifted, if one is. */
  lifted: Id | null;
  /** Where the line is drawn that says where it lands; null for no move. */
  line: LineAt | null;
  /** What the live region says last. */
  said: string;
  say: (text: string) => void;
  /** Keep where every item is now, so that those that move slide. */
  beforeMoving: () => void;
}

/**
 * Arranging a list of items. `ids` are those that can be moved, in their
 * order now; `onMove` puts one at another place among them. `axis` "y"
 * keeps a lifted item in its column (the sidebar), and `scrolls` has the
 * page scroll along where a drag nears the window's top or foot (the
 * Dashboard, which is longer than the window).
 */
export function useArranging<Id extends string>({
  ids,
  label,
  onMove,
  axis = "both",
  scrolls = false,
  gap = 16,
}: {
  ids: readonly Id[];
  label: (id: Id) => string;
  onMove: (id: Id, to: number) => void;
  axis?: "both" | "y";
  scrolls?: boolean;
  /** The room between two items, for where the line is drawn. */
  gap?: number;
}): Arranging<Id> {
  const [lift, setLift] = useState<Lift<Id> | null>(null);
  const [said, setSaid] = useState("");
  const drag = useRef<Drag<Id> | null>(null);
  const elements = useRef(new Map<Id, HTMLElement>());
  const handles = useRef(new Map<Id, HTMLElement>());
  const itemRefs = useRef(new Map<Id, (element: HTMLElement | null) => void>());
  const handleRefs = useRef(new Map<Id, (element: HTMLElement | null) => void>());
  // Where every item was before a move, for it to slide from there.
  const before = useRef<Map<Id, DOMRect> | null>(null);
  // The handle that keeps the focus once its item has moved.
  const keepFocus = useRef<Id | null>(null);
  const latest = useRef({ ids, label, onMove, axis, scrolls });
  useInsertionEffect(() => {
    latest.current = { ids, label, onMove, axis, scrolls };
  });

  const say = useCallback((text: string) => setSaid(text), []);

  const placeSaid = useCallback((id: Id, place: number) => {
    const { label, ids } = latest.current;
    setSaid(`${label(id)}, place ${place + 1} of ${ids.length}`);
  }, []);

  const beforeMoving = useCallback(() => {
    const rects = new Map<Id, DOMRect>();
    for (const [id, element] of elements.current) {
      rects.set(id, element.getBoundingClientRect());
    }
    before.current = rects;
  }, []);

  // After a move: every item that changed its place slides there from where
  // it was, and the handle that was used keeps the focus.
  useLayoutEffect(() => {
    const focus = keepFocus.current;
    keepFocus.current = null;
    if (focus !== null) {
      const handle = handles.current.get(focus);
      if (handle && document.activeElement !== handle) handle.focus();
      handle?.scrollIntoView?.({ block: "nearest" });
    }
    const rects = before.current;
    before.current = null;
    if (!rects || lessMotion()) return;
    for (const [id, was] of rects) {
      const element = elements.current.get(id);
      if (!element || typeof element.animate !== "function") continue;
      const now = element.getBoundingClientRect();
      const dx = was.left - now.left;
      const dy = was.top - now.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      element.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
        { duration: SLIDE, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    }
  });

  /** Where the window is scrolled to, where a drag goes by the page. */
  const offset = useCallback(
    (): Point =>
      latest.current.scrolls
        ? { x: window.scrollX, y: window.scrollY }
        : { x: 0, y: 0 },
    [],
  );

  /** Work out where the lifted item is and where it would land. */
  const follow = useCallback(() => {
    const state = drag.current;
    if (!state?.going) return;
    const shift = offset();
    const point = { x: state.at.x + shift.x, y: state.at.y + shift.y };
    setLift({
      id: state.id,
      dx: latest.current.axis === "y" ? 0 : point.x - state.start.x,
      dy: point.y - state.start.y,
      line: lineAt(state, landingAt(state.boxes, state.from, point), shift, gap),
    });
  }, [offset, gap]);

  const onKey = useRef<(event: KeyboardEvent) => void>(() => {});

  /** End a drag: put the item where it lands, or back where it was. */
  const finish = useCallback(
    (put: boolean) => {
      const state = drag.current;
      if (!state) return;
      drag.current = null;
      cancelAnimationFrame(state.frame);
      window.removeEventListener("keydown", onKey.current, true);
      if (!state.going) return;
      const shift = offset();
      const point = { x: state.at.x + shift.x, y: state.at.y + shift.y };
      const { place } = landingAt(state.boxes, state.from, point);
      beforeMoving();
      if (put && place !== state.from) {
        latest.current.onMove(state.id, place);
        placeSaid(state.id, place);
      } else {
        placeSaid(state.id, state.from);
      }
      setLift(null);
    },
    [offset, beforeMoving, placeSaid],
  );

  // Escape gives a drag up. One listener for as long as `finish` is the
  // same, so that the one a drag adds is the one it takes away.
  useInsertionEffect(() => {
    onKey.current = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !drag.current?.going) return;
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    };
  }, [finish]);

  // A drag that is under way when the page goes is given up.
  useEffect(
    () => () => {
      const state = drag.current;
      if (!state) return;
      cancelAnimationFrame(state.frame);
      window.removeEventListener("keydown", onKey.current, true);
      drag.current = null;
    },
    [],
  );

  /** One frame of a drag: scroll where the pointer is at the window's edge. */
  const step = useCallback(
    function scrollStep(now: number) {
      const state = drag.current;
      if (!state?.going) return;
      const seconds =
        Math.max(0, Math.min(now - state.lastFrame, LONGEST_FRAME)) / 1000;
      state.lastFrame = now;
      const above = EDGE - state.at.y;
      const below = state.at.y - (window.innerHeight - EDGE);
      const into = Math.max(above, below);
      if (into > 0 && seconds > 0) {
        const far = Math.min(FASTEST, into * PER_PIXEL) * seconds;
        window.scrollBy(0, below > 0 ? far : -far);
        follow();
      }
      state.frame = requestAnimationFrame(scrollStep);
    },
    [follow],
  );

  const measure = useCallback((shift: Point): Box[] => {
    return latest.current.ids.map((id) => {
      const rect = elements.current.get(id)?.getBoundingClientRect();
      // An item that is not drawn is nowhere a point can fall.
      if (!rect) return { left: -1e9, top: -1e9, right: -1e9, bottom: -1e9 };
      return {
        left: rect.left + shift.x,
        top: rect.top + shift.y,
        right: rect.right + shift.x,
        bottom: rect.bottom + shift.y,
      };
    });
  }, []);

  const handleProps = useCallback(
    (id: Id) => {
      let ref = handleRefs.current.get(id);
      if (!ref) {
        ref = (element: HTMLElement | null) => {
          if (element) handles.current.set(id, element);
          else handles.current.delete(id);
        };
        handleRefs.current.set(id, ref);
      }
      return {
        ref,
        onKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          const order = latest.current.ids;
          const at = order.indexOf(id);
          if (at === -1) return;
          let to: number;
          switch (event.key) {
            case "ArrowUp":
            case "ArrowLeft":
              to = at - 1;
              break;
            case "ArrowDown":
            case "ArrowRight":
              to = at + 1;
              break;
            case "Home":
              to = 0;
              break;
            case "End":
              to = order.length - 1;
              break;
            default:
              return;
          }
          event.preventDefault();
          event.stopPropagation();
          to = Math.max(0, Math.min(order.length - 1, to));
          if (to !== at) {
            beforeMoving();
            keepFocus.current = id;
            latest.current.onMove(id, to);
          }
          placeSaid(id, to);
        },
        onPointerDown(event: ReactPointerEvent<HTMLElement>) {
          if (event.button !== 0 || drag.current) return;
          const from = latest.current.ids.indexOf(id);
          if (from === -1) return;
          // No text is marked by what follows; the handle takes the focus
          // all the same, so that the keys go on from it.
          event.preventDefault();
          event.currentTarget.focus();
          event.currentTarget.setPointerCapture?.(event.pointerId);
          const shift = offset();
          drag.current = {
            id,
            pointer: event.pointerId,
            from,
            start: { x: event.clientX + shift.x, y: event.clientY + shift.y },
            at: { x: event.clientX, y: event.clientY },
            boxes: measure(shift),
            going: false,
            frame: 0,
            lastFrame: 0,
          };
        },
        onPointerMove(event: ReactPointerEvent<HTMLElement>) {
          const state = drag.current;
          if (!state || state.pointer !== event.pointerId) return;
          state.at = { x: event.clientX, y: event.clientY };
          if (!state.going) {
            const shift = offset();
            const gone = Math.hypot(
              event.clientX + shift.x - state.start.x,
              event.clientY + shift.y - state.start.y,
            );
            if (gone < SLACK) return;
            state.going = true;
            window.addEventListener("keydown", onKey.current, true);
            if (latest.current.scrolls) {
              state.lastFrame = performance.now();
              state.frame = requestAnimationFrame(step);
            }
          }
          follow();
        },
        onPointerUp(event: ReactPointerEvent<HTMLElement>) {
          if (drag.current?.pointer === event.pointerId) finish(true);
        },
        // The system took the pointer away: the item goes back.
        onPointerCancel(event: ReactPointerEvent<HTMLElement>) {
          if (drag.current?.pointer === event.pointerId) finish(false);
        },
        onLostPointerCapture(event: ReactPointerEvent<HTMLElement>) {
          if (drag.current?.pointer === event.pointerId) finish(false);
        },
      };
    },
    [beforeMoving, finish, follow, measure, offset, placeSaid, step],
  );

  const itemRef = useCallback((id: Id) => {
    let ref = itemRefs.current.get(id);
    if (!ref) {
      ref = (element: HTMLElement | null) => {
        if (element) elements.current.set(id, element);
        else elements.current.delete(id);
      };
      itemRefs.current.set(id, ref);
    }
    return ref;
  }, []);

  const itemStyle = useCallback(
    (id: Id): CSSProperties | undefined =>
      lift?.id === id
        ? { transform: `translate(${lift.dx}px, ${lift.dy}px)`, zIndex: 30 }
        : undefined,
    [lift],
  );

  return {
    itemRef,
    itemStyle,
    handleProps,
    lifted: lift?.id ?? null,
    line: lift?.line ?? null,
    said,
    say,
    beforeMoving,
  };
}

/** The line that shows where a lifted item lands. */
export function LandingLine({ at }: { at: LineAt | null }) {
  if (!at) return null;
  return (
    <div
      aria-hidden
      data-landing-line
      className="pointer-events-none fixed z-50 rounded-full bg-brand shadow-[0_0_12px_var(--primary)]"
      style={at}
    />
  );
}

/**
 * Where what arranging does is said to a screen reader. It is there only
 * while the items are arranged, which it is from before the first thing it
 * says: a live region on the page has a dialog that opens over it hide what
 * is beside it one by one, not the page whole.
 */
export function ArrangeSaid({ said }: { said: string }) {
  return (
    <output aria-live="polite" className="sr-only">
      {said}
    </output>
  );
}

/** What a handle's description tells how it is used, by its id. */
export function useHandleHelp(): { id: string; help: ReactNode } {
  const id = useId();
  return {
    id,
    help: (
      <span id={id} className="sr-only">
        Drag it, or move it with the arrow keys, Home and End. Escape is done.
      </span>
    ),
  };
}

/** An item's handle: dragged with the pointer, or moved with the keys. */
export function ArrangeHandle({
  label,
  describedBy,
  className,
  ...props
}: {
  label: string;
  describedBy?: string;
  className?: string;
} & ReturnType<Arranging<string>["handleProps"]>) {
  return (
    <Tip label={`Move ${label}: drag, or the arrow keys`}>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={`Move ${label}`}
        aria-describedby={describedBy}
        data-arrange-handle
        className={cn(
          "shrink-0 cursor-grab touch-none text-muted-foreground hover:text-foreground active:cursor-grabbing",
          className,
        )}
        {...props}
      >
        <GripVertical className="size-3.5" />
      </Button>
    </Tip>
  );
}

/** The switch that hides or shows an item. */
export function ShownSwitch({
  label,
  shown,
  onChange,
  className,
}: {
  label: string;
  shown: boolean;
  onChange: (shown: boolean) => void;
  className?: string;
}) {
  return (
    <Tip label={shown ? `Hide ${label}` : `Show ${label}`}>
      <Switch
        size="sm"
        checked={shown}
        onCheckedChange={onChange}
        aria-label={`Show ${label}`}
        data-arrange-shown
        className={cn("shrink-0", className)}
      />
    </Tip>
  );
}
