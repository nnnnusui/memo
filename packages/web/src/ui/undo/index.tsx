import { createContext, createMemo, untrack, useContext, type ParentProps } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import type { ClientSession } from "@/web/sync/ClientSession";

import { useAggregates, useWatches } from "../subscription";
import { createUndoStacks, type Undo, type UndoStacks } from "./createUndoStacks";
import type { UndoStorage } from "./undoStorage";

export { clearUndoStorage, createUndoStorage } from "./undoStorage";

const UndoStacksContext = createContext<UndoStacks | null>(null);

const UndoContext = createContext<Undo | null>(null);

/** `session` and `storage` are read once. */
export const UndoStacksProvider = (p: ParentProps<{ session: ClientSession; storage: UndoStorage }>) => (
  <UndoStacksContext value={untrack(() => createUndoStacks(p.session, p.storage))}>{p.children}</UndoStacksContext>
);

/** Where an operation is sent, so that it can be taken back in the outermost body around, if any. */
export const useFlows = (session: ClientSession): Pick<ClientSession, "submitFlow" | "hold" | "drop"> => useContext(UndoContext) ?? session;

const WithUndo = (p: ParentProps<{ undo: Undo }>) => {
  const undo = untrack(() => p.undo);
  const next = createMemo(() => [undo.plan("back", 1), undo.plan("forward", 1)]);
  // The page may show none of them, such as those of a removed section.
  useAggregates(() => next().flatMap(({ needs }) => needs));
  useWatches(() => next().flatMap(({ queries }) => queries));
  return <UndoContext value={undo}>{p.children}</UndoContext>;
};

/** What is done in it, its popovers included, goes on the stack of `body`, which is read once. */
export const UndoScope = (p: ParentProps<{ body: ReferentId }>) => {
  const stacks = useContext(UndoStacksContext);
  return stacks ? <WithUndo undo={stacks.of(untrack(() => p.body))}>{p.children}</WithUndo> : <>{p.children}</>;
};
