import { createSignal } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { UndoPlan, UndoStack, type Direction, type Extent, type Undoable } from "@/web/notes/UndoPlan";
import { Part, type ClientSession } from "@/web/sync/ClientSession";

import type { UndoStorage } from "./undoStorage";

type Saved = { load: () => UndoStack | undefined; save: (stack: UndoStack) => void };

const createUndo = (session: ClientSession, rejected: ReadonlySet<string>, saved: Saved | undefined) => {
  // Beside the signal, as a signal gives a value just written only after the next flush.
  let stack = saved?.load() ?? UndoStack.nothing;
  const [changed, setChanged] = createSignal(0, { ownedWrite: true });
  let unsaved = false;
  /** Once all of it is sent, as only that is there after the page is loaded again. */
  const save = () => {
    if (!unsaved || !saved) return;
    const { back, forward } = stack;
    if ([...back, ...forward].some(({ flow }) => ["held", "pending"].includes(session.statusOf(flow).kind))) return;
    const accepted = (undoables: readonly Undoable[]) => undoables.filter(({ flow }) => !rejected.has(flow));
    saved.save({ back: accepted(back), forward: accepted(forward) });
    unsaved = false;
  };
  const set = (next: UndoStack) => {
    stack = next;
    unsaved = true;
    save();
    setChanged((count) => count + 1);
  };
  const plan = (direction: Direction, extent: Extent): UndoPlan => {
    void changed();
    return UndoPlan.of(session, stack, direction, extent);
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
    save,
    /** As planned from the present. Returns what was applied. */
    apply: (direction: Direction, extent: Extent): UndoPlan => {
      const planned = plan(direction, extent);
      const flows = planned.operations.map(({ undoable, steps }) => session.submitFlow(steps, { reverts: undoable.flow }));
      set(UndoStack.applied(stack, direction, planned, flows));
      return planned;
    },
  };
};

export type Undo = ReturnType<typeof createUndo>;

/** One for each outermost body, kept as long as the session, and what was sent of it in `storage`. */
export const createUndoStacks = (session: ClientSession, storage?: UndoStorage) => {
  const undos = new Map<ReferentId, Undo>();
  const rejected = new Set<string>();
  session.onRejected(({ flow }) => flow !== undefined && rejected.add(flow));
  session.subscribe((changed) => {
    if (changed.has(Part.status)) for (const undo of undos.values()) undo.save();
  });
  return {
    of: (body: ReferentId): Undo => {
      const undo = undos.get(body)
        ?? createUndo(session, rejected, storage && { load: () => storage.load(body), save: (stack) => storage.save(body, stack) });
      undos.set(body, undo);
      return undo;
    },
  };
};

export type UndoStacks = ReturnType<typeof createUndoStacks>;
