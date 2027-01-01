import { createMemo, createSignal } from "solid-js";

import type { Direction, UndoPlan } from "@/web/notes/UndoPlan";

import type { Undo } from "./createUndoStacks";
import type { Next } from "./NextHints";

type Open = { direction: Direction; through: string };

/** The undo or redo that is being looked at. It follows the present until it is applied or dropped. */
export const createOpenPlan = (undo: Undo) => {
  // Beside the signal, as a signal gives a value just written only after the next flush.
  let now: Open | undefined;
  const [changes, setChanges] = createSignal(0, { ownedWrite: true });
  const set = (next: Open | undefined) => {
    now = next;
    setChanges((count) => count + 1);
  };
  const current = (): Open | undefined => {
    void changes();
    return now;
  };
  const planOf = ({ direction, through }: Open) => undo.plan(direction, { through });
  const plan = createMemo(() => {
    const open = current();
    return open && planOf(open);
  });
  /** One operation further, whose streams are read before the key for it comes. */
  const further = createMemo((): UndoPlan | undefined => {
    const open = current();
    return open && undo.plan(open.direction, planOf(open).operations.length + 1);
  });
  return {
    now: current,
    plan,
    further,
    /** What one more undo and one more redo would change: an operation that the plan does not have yet, or its last one. */
    next: createMemo((): Next => {
      const [open, operations] = [current(), plan()?.operations ?? []];
      if (!open) return {};
      const [longer, last] = [further()?.operations[operations.length], operations.at(-1)];
      return {
        ...(longer ? { [open.direction]: { operation: longer, done: false } } : {}),
        ...(last ? { [open.direction === "back" ? "forward" : "back"]: { operation: last, done: true } } : {}),
      };
    }),
    /** Opens it, or has it go one operation further in its direction, and one less in the other. */
    press: (direction: Direction) => {
      const count = now ? planOf(now).operations.length + (direction === now.direction ? 1 : -1) : 1;
      const towards = now?.direction ?? direction;
      const last = undo.plan(towards, count).operations.at(-1);
      set(last && { direction: towards, through: last.undoable.flow });
    },
    drop: () => set(undefined),
  };
};

export type OpenPlan = ReturnType<typeof createOpenPlan>;
