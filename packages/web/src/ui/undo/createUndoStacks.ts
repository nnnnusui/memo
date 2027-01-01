import { createSignal } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { UndoPlan, UndoStack, type Direction } from "@/web/notes/UndoPlan";
import type { ClientSession } from "@/web/sync/ClientSession";

const createUndo = (session: ClientSession) => {
  // Beside the signal, as a signal gives a value just written only after the next flush.
  let stack = UndoStack.nothing;
  const [changed, setChanged] = createSignal(0, { ownedWrite: true });
  const set = (next: UndoStack) => {
    stack = next;
    setChanged((count) => count + 1);
  };
  const plan = (direction: Direction, count: number): UndoPlan => {
    void changed();
    return UndoPlan.of(session, stack, direction, count);
  };
  const recorded = (send: ClientSession["hold"]): ClientSession["hold"] => (steps) => {
    const undoable = UndoStack.undoableOf(session, steps);
    const flow = send(steps);
    if (undoable) set(UndoStack.push(stack, { ...undoable, flow }));
    return flow;
  };
  return {
    submitFlow: recorded((steps) => session.submitFlow(steps)),
    hold: recorded((steps) => session.hold(steps)),
    drop: (flow: string) => {
      session.drop(flow);
      set(UndoStack.remove(stack, flow));
    },
    plan,
    /** As planned from the present. Returns what was applied. */
    apply: (direction: Direction, count: number): UndoPlan => {
      const planned = plan(direction, count);
      const flows = planned.operations.map(({ undoable, steps }) => session.submitFlow(steps, { reverts: undoable.flow }));
      set(UndoStack.applied(stack, direction, planned, flows));
      return planned;
    },
  };
};

export type Undo = ReturnType<typeof createUndo>;

/** One for each outermost body, kept as long as the session. */
export const createUndoStacks = (session: ClientSession) => {
  const undos = new Map<ReferentId, Undo>();
  return {
    of: (body: ReferentId): Undo => {
      const undo = undos.get(body) ?? createUndo(session);
      undos.set(body, undo);
      return undo;
    },
  };
};

export type UndoStacks = ReturnType<typeof createUndoStacks>;
