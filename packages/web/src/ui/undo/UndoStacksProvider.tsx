import { createContext, untrack, type ParentProps } from "solid-js";

import type { ClientSession } from "@/web/sync/ClientSession";

import { createUndoStacks, type UndoStacks } from "./createUndoStacks";
import type { UndoStorage } from "./undoStorage";

export const UndoStacksContext = createContext<UndoStacks | null>(null);

/** `session` and `storage` are read once. */
export const UndoStacksProvider = (p: ParentProps<{ session: ClientSession; storage?: UndoStorage }>) => (
  <UndoStacksContext value={untrack(() => createUndoStacks(p.session, p.storage))}>{p.children}</UndoStacksContext>
);
