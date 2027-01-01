import { createContext, createMemo, createSignal, flush, onSettled, untrack, useContext, type ParentProps } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import { ChangedPlace } from "@/web/notes/ChangedPlace";
import type { Direction } from "@/web/notes/UndoPlan";
import type { ClientSession } from "@/web/sync/ClientSession";

import { useEditMode } from "../EditScope";
import { createFocusScope, FocusScopeProvider, useFocusTree } from "../focus";
import { useHistoryScope } from "../history/HistoryScope";
import { bindKeys } from "../keyGuide";
import { useAggregates, useWatches } from "../subscription";
import { createUndoStacks, type Undo, type UndoStacks } from "./createUndoStacks";
import { showPlace } from "./showPlace";
import type { UndoStorage } from "./undoStorage";

export { blockAttribute, chunkAttribute } from "./showPlace";
export { clearUndoStorage, createUndoStorage } from "./undoStorage";

export const undoGuide = { back: "元に戻す", forward: "やり直す" } as const satisfies Record<Direction, string>;

const UndoStacksContext = createContext<UndoStacks | null>(null);

type UndoContextValue = {
  flows: Undo;
  allowed: () => boolean;
  /** One operation, with the caret going to what it changed. */
  go: (direction: Direction) => void;
};

const UndoContext = createContext<UndoContextValue | null>(null);

/** `session` and `storage` are read once. */
export const UndoStacksProvider = (p: ParentProps<{ session: ClientSession; storage: UndoStorage }>) => (
  <UndoStacksContext value={untrack(() => createUndoStacks(p.session, p.storage))}>{p.children}</UndoStacksContext>
);

/** That of the outermost body around. `null` where nothing can be undone. */
export const useUndo = () => useContext(UndoContext);

/** Where an operation is sent, so that it can be taken back in the outermost body around, if any. */
export const useFlows = (session: ClientSession): Pick<ClientSession, "submitFlow" | "hold" | "drop"> => useUndo()?.flows ?? session;

/** An input field has the undo of the browser. */
const inField = () => document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;

const WithUndo = (p: ParentProps<{ session: ClientSession; undo: Undo }>) => {
  const undo = untrack(() => p.undo);
  const next = createMemo(() => [undo.plan("back", 1), undo.plan("forward", 1)]);
  // The page may show none of them, such as those of a removed section.
  useAggregates(() => next().flatMap(({ needs }) => needs));
  useWatches(() => next().flatMap(({ queries }) => queries));

  const [root, setRoot] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const scope = createFocusScope("group", root);
  const focus = useFocusTree();
  const mode = useEditMode();
  const readOnly = useReadOnly();
  const history = useHistoryScope();
  // Also while the text is only read, as annotating is offered then.
  const allowed = () => (mode ? mode.writable() : !readOnly()) && (history.chosen() === undefined || history.comparing());

  const go = (direction: Direction) => {
    const { session } = p;
    const { operations, views } = undo.plan(direction, 1);
    const place = ChangedPlace.of(session, views, operations.flatMap(({ steps }) => steps));
    undo.apply(direction, 1);
    flush();
    // After a frame, as a block that comes back is drawn by then.
    requestAnimationFrame(() => {
      const element = untrack(root);
      if (element?.isConnected && operations.length > 0) showPlace(element, place);
    });
  };
  const guideOf = (direction: Direction) => () =>
    (focus.lastWithin(scope) && !inField() && allowed() && undo.plan(direction, 1).operations.length > 0 ? undoGuide[direction] : undefined);
  // On the page, as the popovers of the body are at its end.
  onSettled(() => bindKeys(document, [
    { trigger: "Ctrl+Z", guide: guideOf("back"), run: () => go("back") },
    { trigger: "Ctrl+Shift+Z", guide: guideOf("forward"), run: () => go("forward") },
  ]));

  return (
    <UndoContext value={{ flows: undo, allowed, go }}>
      <FocusScopeProvider scope={scope}>
        <div class="outline-none"
          ref={(element) => setRoot(() => element)}
          tabindex={-1}
        >
          {p.children}
        </div>
      </FocusScopeProvider>
    </UndoContext>
  );
};

/** What is done in it, its popovers included, goes on the stack of `body`, which is read once. */
export const UndoScope = (p: ParentProps<{ session: ClientSession; body: ReferentId }>) => {
  const stacks = useContext(UndoStacksContext);
  return stacks
    ? <WithUndo session={p.session} undo={stacks.of(untrack(() => p.body))}>{p.children}</WithUndo>
    : <>{p.children}</>;
};
