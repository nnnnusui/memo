import { createContext, createSignal, untrack, useContext, type ParentProps } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import type { Direction } from "@/web/notes/UndoPlan";
import type { ClientSession } from "@/web/sync/ClientSession";

import { createUndoStacks, type UndoStacks } from "./createUndoStacks";
import type { UndoStorage } from "./undoStorage";

/** What the keys of a body on the page do, for a button that may be anywhere on it. */
export type UndoControls = { offered: (direction: Direction) => boolean; go: (direction: Direction) => void };

const createShownControls = () => {
  const [shown, setShown] = createSignal<ReadonlyMap<ReferentId, UndoControls>>(new Map(), { ownedWrite: true });
  return {
    of: (body: ReferentId) => shown().get(body),
    /** Returns the release. */
    show: (body: ReferentId, controls: UndoControls) => {
      setShown((all) => new Map(all).set(body, controls));
      return () => setShown((all) => (all.get(body) === controls ? new Map([...all].filter(([id]) => id !== body)) : all));
    },
  };
};

export const UndoStacksContext = createContext<{ stacks: UndoStacks; controls: ReturnType<typeof createShownControls> } | null>(null);

/** `undefined` while the body is not on the page, or nothing can be undone there. */
export const useUndoControls = (body: () => ReferentId | undefined) => {
  const context = useContext(UndoStacksContext);
  return () => {
    const id = body();
    return id && context?.controls.of(id);
  };
};

/** `session` and `storage` are read once. */
export const UndoStacksProvider = (p: ParentProps<{ session: ClientSession; storage?: UndoStorage }>) => (
  <UndoStacksContext value={{ stacks: untrack(() => createUndoStacks(p.session, p.storage)), controls: createShownControls() }}>
    {p.children}
  </UndoStacksContext>
);
