import { createMemo, createSignal } from "solid-js";

import type { Direction, UndoPlan } from "@/web/notes/UndoPlan";

import type { Undo } from "./createUndoStacks";
import type { Ends } from "./NextHint";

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
  const ends = createMemo((): Ends => {
    const operations = plan()?.operations ?? [];
    return { last: operations.at(-1), further: further()?.operations[operations.length] };
  });
  return {
    now: current,
    plan,
    further,
    ends,
    /** Whether the key of `direction` does something while it is open. */
    goes: (direction: Direction): boolean => ends()[direction === current()?.direction ? "further" : "last"] !== undefined,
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
