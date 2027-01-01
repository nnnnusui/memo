import { createMemo, createSignal } from "solid-js";

import type { Direction, UndoPlan } from "@/web/notes/UndoPlan";

import type { Undo } from "./createUndoStacks";

/** `seen` is what the plan did when the user made or acknowledged it. */
type Open = { direction: Direction; through: string; seen: string };

const actsOf = ({ operations }: UndoPlan) => JSON.stringify(operations.map(({ undoable, steps }) => [undoable.flow, steps]));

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
  const isChanged = (open: Open) => actsOf(planOf(open)) !== open.seen;
  return {
    now: current,
    plan: createMemo(() => {
      const open = current();
      return open && planOf(open);
    }),
    /** Whether others had it do something else than the user has seen. */
    changed: createMemo(() => {
      const open = current();
      return open !== undefined && isChanged(open);
    }),
    /** One operation further, whose streams are read before the key for it comes. */
    reach: (): readonly UndoPlan[] => {
      const open = current();
      return open ? [undo.plan(open.direction, planOf(open).operations.length + 1)] : [];
    },
    /** Opens it, or has it go one operation further in its direction, and one less in the other. */
    press: (direction: Direction) => {
      const count = now ? planOf(now).operations.length + (direction === now.direction ? 1 : -1) : 1;
      const towards = now?.direction ?? direction;
      const plan = undo.plan(towards, count);
      const last = plan.operations.at(-1);
      set(last && { direction: towards, through: last.undoable.flow, seen: actsOf(plan) });
    },
    /** Returns whether there was something to acknowledge. */
    acknowledge: (): boolean => {
      if (!now || !isChanged(now)) return false;
      set({ ...now, seen: actsOf(planOf(now)) });
      return true;
    },
    drop: () => set(undefined),
  };
};
