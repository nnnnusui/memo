import type { ReferentId } from "@/core/domain/id";
import { syncLogger } from "@/web/logger";
import type { Undoable, UndoStack } from "@/web/notes/UndoPlan";

export type UndoStorage = {
  load: (body: ReferentId) => UndoStack | undefined;
  save: (body: ReferentId, stack: UndoStack) => void;
};

type Kept = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

/** Their payloads have a text that the user typed or chose. */
const withText = new Set(["rename", "unlabel", "addAlias"]);

/** Those further away than one with a text go with it, as they are taken back after it. */
const withoutText = (undoables: readonly Undoable[]): readonly Undoable[] =>
  undoables.filter((_, index) => !undoables.slice(index).some(({ reverting }) => reverting.some(({ kind }) => withText.has(kind))));

const prefixOf = (user: string) => `memo.undo:${user}:`;

/** That of `user` in this tab, which the browser empties as the tab is closed. */
export const createUndoStorage = (storage: () => Kept, user: string): UndoStorage => ({
  load: (body) => {
    try {
      const kept = storage().getItem(prefixOf(user) + body);
      return kept === null ? undefined : JSON.parse(kept) as UndoStack;
    } catch (error) {
      syncLogger.warn("What can be undone could not be restored: {error}", { error });
      return undefined;
    }
  },
  save: (body, { back, forward }) => {
    try {
      storage().setItem(prefixOf(user) + body, JSON.stringify({ back: withoutText(back), forward: withoutText(forward) }));
    } catch (error) {
      syncLogger.warn("What can be undone could not be kept: {error}", { error });
    }
  },
});

export const clearUndoStorage = (storage: () => Kept, user: string): void => {
  try {
    const kept = storage();
    const keys = Array.from({ length: kept.length }, (_, index) => kept.key(index));
    for (const key of keys) if (key?.startsWith(prefixOf(user))) kept.removeItem(key);
  } catch (error) {
    syncLogger.warn("What can be undone could not be cleared: {error}", { error });
  }
};
