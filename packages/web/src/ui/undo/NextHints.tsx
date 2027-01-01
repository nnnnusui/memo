import { createEffect, createSignal, For, onCleanup, onSettled, Show, type ParentProps } from "solid-js";

import { ChangedPlace } from "@/web/notes/ChangedPlace";
import type { Direction, UndoOperation } from "@/web/notes/UndoPlan";

import { diffBlockAttribute, diffChunkAttribute } from "../diff/DiffRows";
import { DomText } from "../editable/domText";
import { drawn } from "../keyGuide/triggers";
import { StyleKeyHint } from "../style/StyleKeyHint";

export const undoKeys = { back: "Ctrl+Z", forward: "Ctrl+Shift+Z" } as const satisfies Record<Direction, string>;

export const directions = ["back", "forward"] as const satisfies readonly Direction[];

/** What the next key of each direction changes. `done` is for what the plan already has, and would take out. */
export type Next = Partial<Record<Direction, { operation: UndoOperation; done: boolean }>>;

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
const pointOf = (root: HTMLElement, { operation: { before, after, steps }, done }: NonNullable<Next[Direction]>): Point | undefined => {
  // Told on what is drawn: the body after it once it is done, and before it until then.
  const [other, shown] = done ? [before, after] : [after, before];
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

/** In pixels, somewhat more than the hint of each key is wide. */
const widths = { back: 56, forward: 96 } as const satisfies Record<Direction, number>;

/** Hints of the keys at what each changes next, over `children`, the body of a plan. `onMissing` is told of those without a place in it. */
export const NextHints = (props: ParentProps<{ next: Next; onMissing: (directions: readonly Direction[]) => void }>) => {
  let root: HTMLElement | undefined;
  const hints = new Map<Direction, HTMLElement>();
  const [points, setPoints] = createSignal<Partial<Record<Direction, Point>>>({}, { ownedWrite: true });
  let frame = 0;
  let last: string | undefined;
  const measure = (next: Next) => {
    if (!root?.isConnected) return;
    const from = root.getBoundingClientRect();
    const own = root;
    const found = directions.flatMap((direction) => {
      const each = next[direction];
      const point = each && pointOf(own, each);
      return point ? [[direction, { x: point.x - from.x, y: point.y - from.y }] as const] : [];
    });
    const [back, forward] = found.map(([, point]) => point);
    const together = back && forward && Math.abs(back.y - forward.y) < 16 && back.x - forward.x < widths.forward && forward.x - back.x < widths.back;
    setPoints({ ...Object.fromEntries(found), ...(together ? { forward: { x: back.x + widths.back, y: back.y } } : {}) });
    props.onMissing(directions.filter((direction) => next[direction] && !found.some(([each]) => each === direction)));
    const done = directions.find((direction) => next[direction]?.done);
    const flow = done && next[done]?.operation.undoable.flow;
    if (flow === last) return;
    last = flow;
    frame = requestAnimationFrame(() => (done ? hints.get(done)?.scrollIntoView({ block: "nearest" }) : undefined));
  };
  /** Once the body is drawn. */
  const schedule = (next: Next) => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => measure(next));
  };
  let current: Next = {};
  createEffect(() => props.next, (next) => {
    current = next;
    schedule(next);
  });
  onSettled(() => {
    if (!root) return;
    const observer = new ResizeObserver(() => schedule(current));
    observer.observe(root);
    return () => observer.disconnect();
  });
  onCleanup(() => cancelAnimationFrame(frame));
  return (
    <div class="relative pt-4"
      ref={(element) => (root = element)}
    >
      {props.children}
      <For each={directions}>
        {(direction) => (
          <Show when={points()[direction]}>
            {(point) => (
              <div class="pointer-events-none absolute z-[2] scroll-mt-20 scroll-mb-20"
                ref={(element) => hints.set(direction, element)}
                style={{ left: `${point().x}px`, top: `${point().y}px` }}
                aria-hidden="true"
                data-testid="next-hint"
              >
                <StyleKeyHint class="-left-3.5 bottom-1">{drawn(undoKeys[direction])}</StyleKeyHint>
              </div>
            )}
          </Show>
        )}
      </For>
    </div>
  );
};
