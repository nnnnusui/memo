import { createStore, For, omit, onSettled, ParentProps, Show } from "solid-js";

import { cn } from "@/web/fn/cn";
import { useIdDeclared } from "@/web/ui/id";
import { usePersistence } from "@/web/ui/layout";

import { Polymorphic, PolymorphicAs, PolymorphicProps } from "./Polymorphic";

/** An edge of a resizable element. */
export type ResizableEdge = "top" | "left" | "right" | "bottom";

/** Where a drag is: started, moving, or ended, when the size is settled. */
export type DragPhase = "start" | "preview" | "confirmed";

export type ResizableSize = { width: number; height: number };

export type ResizeEvent = {
  phase: DragPhase;
  result: ResizableSize;
  ratio: { width: number; height: number };
};

export type OnResize = (event: ResizeEvent) => void;

const edges: readonly ResizableEdge[] = ["left", "right", "top", "bottom"];

/** The size saved, of what of it is valid. */
const parseSize = (value: unknown): Partial<ResizableSize> => {
  if (typeof value !== "object" || value === null) return {};
  const { width, height } = value as Record<string, unknown>;
  return { ...(typeof width === "number" ? { width } : {}), ...(typeof height === "number" ? { height } : {}) };
};

const opposite: Record<ResizableEdge, ResizableEdge> = { left: "right", right: "left", top: "bottom", bottom: "top" };

/** The arrow keys that move each edge's handle, as the offsets of a step. */
const keySteps: Record<ResizableEdge, Record<string, { x: number; y: number }>> = {
  left: { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 } },
  right: { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 } },
  top: { ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } },
  bottom: { ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } },
};


/**
 * A drag handle on one edge. Reports the pointer's offset from where the drag started; the pointer is captured, so the
 * drag continues outside the handle. Focused, the arrow keys along its axis move it by `keyStep`, each press reported
 * as a whole drag.
 */
const Resizer = <Start,>(p: {
  edge: ResizableEdge;
  /** Read once when the drag starts and handed back with every offset. */
  startState: () => Start;
  onDrag: (event: { phase: DragPhase; start: Start; delta: { x: number; y: number } }) => void;
  /** Pixels an arrow key moves the handle. */
  keyStep: number;
  /** The handle's `aria-label`. */
  label?: string | undefined;
}) => {
  const onKeyDown = (event: KeyboardEvent) => {
    const step = keySteps[p.edge][event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const start = p.startState();
    const delta = { x: step.x * p.keyStep, y: step.y * p.keyStep };
    p.onDrag({ phase: "start", start, delta: { x: 0, y: 0 } });
    p.onDrag({ phase: "confirmed", start, delta });
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement;
    const origin = { x: event.clientX, y: event.clientY };
    const start = p.startState();
    const deltaOf = (next: PointerEvent) => ({ x: next.clientX - origin.x, y: next.clientY - origin.y });
    target.setPointerCapture(event.pointerId);
    p.onDrag({ phase: "start", start, delta: { x: 0, y: 0 } });

    const onMove = (next: PointerEvent) => p.onDrag({ phase: "preview", start, delta: deltaOf(next) });
    const onEnd = (next: PointerEvent) => {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onEnd);
      target.removeEventListener("pointercancel", onEnd);
      p.onDrag({ phase: "confirmed", start, delta: deltaOf(next) });
    };
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onEnd);
    target.addEventListener("pointercancel", onEnd);
  };

  return (
    // Each handle sits across its edge, half outside it, with the cursor of its axis.
    <div
      class={cn(
        "pointer-events-auto touch-none data-[edge=bottom]:cursor-ns-resize data-[edge=left]:cursor-ew-resize",
        "data-[edge=right]:cursor-ew-resize data-[edge=top]:cursor-ns-resize",
        "absolute data-[edge=bottom]:inset-x-0 data-[edge=left]:inset-y-0 data-[edge=right]:inset-y-0",
        "data-[edge=top]:inset-x-0 data-[edge=top]:top-0 data-[edge=left]:left-0 data-[edge=right]:right-0",
        "data-[edge=bottom]:bottom-0 data-[edge=left]:w-1.5 data-[edge=right]:w-1.5 data-[edge=bottom]:h-1.5",
        "data-[edge=top]:h-1.5 data-[edge=bottom]:translate-y-1/2 data-[edge=left]:-translate-x-1/2",
        "data-[edge=right]:translate-x-1/2 data-[edge=top]:-translate-y-1/2",
        "focus-visible:bg-accent/60 hover:bg-accent/60 outline-none",
      )}
      role="separator"
      tabindex={0}
      data-edge={p.edge}
      aria-orientation={p.edge === "left" || p.edge === "right" ? "vertical" : "horizontal"}
      aria-label={p.label}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    />
  );
};

/**
 * An element resized by dragging its edges, or by the arrow keys on a focused edge, ported from legacity_util
 * `shared-web`. With an `id` under a `<LayoutPersistence>`, the size is saved and restored when it mounts. When the opposite edge is resizable too, it grows by twice the drag, as if
 * anchored at its center. Only the dragged axes get a fixed size; the others keep following the element's classes
 * (e.g. `h-full`), and `min-*`/`max-*` classes still apply. `as` makes another element, or a component, the one
 * resized.
 * @example
 * ```tsx
 * <Resizable as="nav" class="w-64 min-w-40" resizable={["right"]} handleLabel="幅を変える">...</Resizable>
 * ```
 */
export const Resizable = <
  As extends PolymorphicAs = "div",
>(p: PolymorphicProps<As, ParentProps<{
  /** Edges with a handle; every edge when omitted. */
  resizable?: readonly ResizableEdge[];
  disabled?: boolean;
  onResize?: OnResize;
  /**
   * Lower snake_case under the enclosing `<Id>` scopes (see `useId`), the element's id and that of its saved size;
   * read once.
   */
  id?: string;
  /** Pixels an arrow key resizes by; 16 by default. */
  keyStep?: number;
  /** The `aria-label` of the handles. */
  handleLabel?: string;
  class?: string;
  /** Merged under the resized width/height. */
  style?: Record<string, string>;
  ref?: (element: HTMLElement) => void;
}>>) => {
  const wrappedProps = omit(p, "as", "children", "resizable", "disabled", "onResize", "id", "keyStep", "handleLabel", "class", "style", "ref");
  const [state, setState] = createStore({
    size: {} as Partial<ResizableSize>,
    inAction: false,
  });
  let element: HTMLElement | undefined;
  const isResizable = (edge: ResizableEdge) => !p.resizable || p.resizable.includes(edge);
  const id = useIdDeclared(() => p.id);
  const persistence = usePersistence(id);
  onSettled(() => {
    if (!persistence) return;
    const stored = parseSize(persistence.load());
    setState((s) => {
      s.size = stored;
    });
  });

  /** Measured when a drag starts, so the element keeps following its classes until it is resized. */
  const startSize = (): ResizableSize => ({
    width: element?.offsetWidth ?? 0,
    height: element?.offsetHeight ?? 0,
  });

  const onDrag = (edge: ResizableEdge, event: { phase: DragPhase; start: ResizableSize; delta: { x: number; y: number } }) => {
    const factor = isResizable(opposite[edge]) ? 2 : 1;
    const prev = event.start;
    const next: ResizableSize = (() => {
      switch (edge) {
        case "top": return { ...prev, height: Math.max(prev.height - event.delta.y * factor, 0) };
        case "bottom": return { ...prev, height: Math.max(prev.height + event.delta.y * factor, 0) };
        case "left": return { ...prev, width: Math.max(prev.width - event.delta.x * factor, 0) };
        case "right": return { ...prev, width: Math.max(prev.width + event.delta.x * factor, 0) };
      }
    })();
    const axis = edge === "top" || edge === "bottom" ? "height" : "width";
    setState((s) => {
      s.size[axis] = next[axis];
      s.inAction = event.phase !== "confirmed";
    });
    // From the values set rather than the store, whose writes are batched.
    if (event.phase === "confirmed") persistence?.save({ ...state.size, [axis]: next[axis] });
    p.onResize?.({
      phase: event.phase,
      result: next,
      ratio: { width: next.width / (prev.width || 1), height: next.height / (prev.height || 1) },
    });
  };

  const style = () => ({
    ...p.style,
    ...(state.size.width == null ? {} : { width: `${state.size.width}px` }),
    ...(state.size.height == null ? {} : { height: `${state.size.height}px` }),
  });

  return (
    <Polymorphic {...wrappedProps}
      as={p.as ?? "div"}
      id={id}
      class={cn("relative", p.class)}
      style={style()}
      ref={(ref: HTMLElement) => {
        element = ref;
        p.ref?.(ref);
      }}
    >
      <Show when={p.disabled !== true}>
        <div class="pointer-events-none absolute inset-0 z-10 data-[in-action]:bg-accent/8"
          data-in-action={state.inAction}
        >
          <For each={edges.filter(isResizable)}>
            {(edge) => (
              <Resizer edge={edge}
                startState={startSize}
                onDrag={(event) => onDrag(edge, event)}
                keyStep={p.keyStep ?? 16}
                label={p.handleLabel}
              />
            )}
          </For>
        </div>
      </Show>
      {p.children}
    </Polymorphic>
  );
};
