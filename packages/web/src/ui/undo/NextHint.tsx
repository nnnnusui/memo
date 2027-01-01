import { createEffect, createSignal, onCleanup, onSettled, Show, type ParentProps } from "solid-js";

import { ChangedPlace } from "@/web/notes/ChangedPlace";
import type { Direction, UndoOperation } from "@/web/notes/UndoPlan";

import { diffBlockAttribute, diffChunkAttribute } from "../diff/DiffRows";
import { DomText } from "../editable/domText";
import { drawn } from "../keyGuide/triggers";
import { StyleKeyHint } from "../style/StyleKeyHint";

export const undoKeys = { back: "Ctrl+Z", forward: "Ctrl+Shift+Z" } as const satisfies Record<Direction, string>;

export const directions = ["back", "forward"] as const satisfies readonly Direction[];

/** Of an open plan: the operation that it took in last, and the one that going further takes in. */
export type Ends = { last: UndoOperation | undefined; further: UndoOperation | undefined };

export type End = keyof Ends;

const ends = ["last", "further"] as const satisfies readonly End[];

type Point = { x: number; y: number };

const boxAt = (text: HTMLElement, offset: number): Point => {
  const range = document.createRange();
  const at = DomText.pointAt(text, offset);
  range.setStart(at.node, at.offset);
  const { x, y, height } = range.getBoundingClientRect();
  // The browser gives no box where the point is beside no character.
  return height > 0 ? { x, y } : text.getBoundingClientRect();
};

/** In the window. `undefined` when it changed nothing that is drawn in `root`. */
const pointOf = (root: HTMLElement, { before, after, steps }: UndoOperation, end: End): Point | undefined => {
  // Told on what is drawn, which is the body after the last one.
  const [other, shown] = end === "last" ? [before, after] : [after, before];
  for (const id of ChangedPlace.blocksOf(other, shown, steps)) {
    const block = root.querySelector(`[${diffBlockAttribute}="${id}"]`);
    const part = block?.querySelector(`[${diffChunkAttribute}]`) ?? block;
    if (part) return part.getBoundingClientRect();
  }
  const place = ChangedPlace.of(other, shown, steps);
  if (place?.kind === "block") return root.querySelector(`[${diffBlockAttribute}="${place.block}"]`)?.getBoundingClientRect();
  const text = place && root.querySelector<HTMLElement>(`[${diffChunkAttribute}="${place.chunk}"]`);
  return text ? boxAt(text, place.offset ?? Infinity) : undefined;
};

/**
 * Over `children`, the body of a plan, the key of `direction` at what it takes in next. What the plan took in last is
 * scrolled to. `onMissing` is told of those without a place in the body.
 */
export const NextHint = (props: ParentProps<{ direction: Direction; ends: Ends; onMissing: (ends: readonly End[]) => void }>) => {
  let root: HTMLElement | undefined;
  let lastPlace: HTMLElement | undefined;
  const [points, setPoints] = createSignal<Partial<Record<End, Point>>>({}, { ownedWrite: true });
  let frame = 0;
  let scrolledTo: string | undefined;
  const measure = (operations: Ends) => {
    if (!root?.isConnected) return;
    const from = root.getBoundingClientRect();
    const own = root;
    const found = ends.flatMap((end) => {
      const operation = operations[end];
      const point = operation && pointOf(own, operation, end);
      return point ? [[end, { x: point.x - from.x, y: point.y - from.y }] as const] : [];
    });
    setPoints(Object.fromEntries(found));
    props.onMissing(ends.filter((end) => operations[end] && !found.some(([each]) => each === end)));
    const flow = operations.last?.undoable.flow;
    if (flow === scrolledTo) return;
    scrolledTo = flow;
    frame = requestAnimationFrame(() => lastPlace?.scrollIntoView({ block: "nearest" }));
  };
  /** Once the body is drawn. */
  const schedule = (operations: Ends) => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => measure(operations));
  };
  let current: Ends = { last: undefined, further: undefined };
  createEffect(() => props.ends, (operations) => {
    current = operations;
    schedule(operations);
  });
  onSettled(() => {
    if (!root) return;
    const observer = new ResizeObserver(() => schedule(current));
    observer.observe(root);
    return () => observer.disconnect();
  });
  onCleanup(() => cancelAnimationFrame(frame));
  const at = (point: Point) => ({ left: `${point.x}px`, top: `${point.y}px` });
  return (
    <div class="relative pt-4"
      ref={(element) => (root = element)}
    >
      {props.children}
      <Show when={points().last}>
        {(point) => (
          <div class="pointer-events-none absolute scroll-mt-20 scroll-mb-20"
            ref={(element) => (lastPlace = element)}
            style={at(point())}
          />
        )}
      </Show>
      <Show when={points().further}>
        {(point) => (
          <div class="pointer-events-none absolute z-[2]"
            style={at(point())}
            aria-hidden="true"
            data-testid="next-hint"
          >
            <StyleKeyHint class="-left-3.5 bottom-1">{drawn(undoKeys[props.direction])}</StyleKeyHint>
          </div>
        )}
      </Show>
    </div>
  );
};
