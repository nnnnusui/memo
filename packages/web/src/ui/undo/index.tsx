import { createContext, createMemo, createSignal, flush, onSettled, Show, untrack, useContext, type ParentProps } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import { ChangedPlace } from "@/web/notes/ChangedPlace";
import type { Direction, Extent } from "@/web/notes/UndoPlan";
import type { ClientSession } from "@/web/sync/ClientSession";

import { DomText, type TextSelectionOffsets } from "../editable/domText";
import { useEditMode } from "../EditScope";
import { createFocusScope, FocusScopeProvider, useFocusTree } from "../focus";
import { useHistoryScope } from "../history/HistoryScope";
import { bindKeys } from "../keyGuide";
import { useAggregates, useWatches } from "../subscription";
import { createOpenPlan } from "./createOpenPlan";
import { createUndoStacks, type Undo, type UndoStacks } from "./createUndoStacks";
import { PlannedBody } from "./PlannedBody";
import { showPlace } from "./showPlace";
import { UndoContext, undoGuide } from "./UndoContext";
import type { UndoStorage } from "./undoStorage";

export { clearUndoStorage, createUndoStorage } from "./undoStorage";

const UndoStacksContext = createContext<UndoStacks | null>(null);

/** `session` and `storage` are read once. */
export const UndoStacksProvider = (p: ParentProps<{ session: ClientSession; storage?: UndoStorage }>) => (
  <UndoStacksContext value={untrack(() => createUndoStacks(p.session, p.storage))}>{p.children}</UndoStacksContext>
);

const isEdit = ({ key, ctrlKey, metaKey, altKey }: KeyboardEvent) =>
  !ctrlKey && !metaKey && !altKey && (Array.from(key).length === 1 || key === "Backspace" || key === "Delete");

/** An input field has the undo of the browser. */
const inField = () => document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;

type ScopeProps = ParentProps<{
  session: ClientSession;
  body: ReferentId;
  /** Whether the keys open a plan, which shows in place of the children until it is applied or dropped. */
  confirming?: boolean | undefined;
}>;

const WithUndo = (p: ScopeProps & { undo: Undo }) => {
  const undo = untrack(() => p.undo);
  const open = createOpenPlan(undo);
  const next = createMemo(() => [undo.plan("back", 1), undo.plan("forward", 1), ...open.reach()]);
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

  let left: { element: HTMLElement; selection: TextSelectionOffsets } | undefined;

  const apply = (direction: Direction, extent: Extent) => {
    const { session } = p;
    const { operations, views } = undo.plan(direction, extent);
    const place = ChangedPlace.of(session, views, operations.flatMap(({ steps }) => steps));
    undo.apply(direction, extent);
    flush();
    // After a frame, as a block that comes back is drawn by then.
    requestAnimationFrame(() => {
      const element = untrack(root);
      if (element?.isConnected && operations.length > 0) showPlace(element, place);
    });
  };
  const backToText = () => {
    flush();
    if (!left?.element.isConnected) return untrack(root)?.focus({ preventScroll: true });
    left.element.focus({ preventScroll: true });
    DomText.select(left.element, left.selection);
  };
  const drop = () => {
    open.drop();
    backToText();
  };
  const confirm = () => {
    if (open.acknowledge()) return;
    const now = open.now();
    open.drop();
    backToText();
    if (now) apply(now.direction, { through: now.through });
  };
  const go = (direction: Direction) => {
    if (!p.confirming) return apply(direction, 1);
    const element = document.activeElement;
    if (!open.now()) {
      const selection = element instanceof HTMLElement && element.isContentEditable ? DomText.selectionOf(element) : undefined;
      left = selection && { element: element as HTMLElement, selection };
    }
    open.press(direction);
    if (!open.now()) return backToText();
    flush();
    untrack(root)?.focus({ preventScroll: true });
  };
  const reached = () => focus.lastWithin(scope) && !inField();
  const guideOf = (direction: Direction) => () => {
    if (!reached() || !allowed()) return undefined;
    const now = open.now();
    if (now) return direction === now.direction ? "もう 1 つ先まで" : "1 つ手前まで";
    return undo.plan(direction, 1).operations.length > 0 ? undoGuide[direction] : undefined;
  };
  // A button of the bar has Enter press it.
  const mayConfirm = () => open.now() !== undefined && reached() && allowed() && !(document.activeElement instanceof HTMLButtonElement);
  // On the page, as the popovers of the body are at its end.
  onSettled(() => bindKeys(document, [
    { trigger: "Ctrl+Z", guide: guideOf("back"), run: () => go("back") },
    { trigger: "Ctrl+Shift+Z", guide: guideOf("forward"), run: () => go("forward") },
    { trigger: "Enter", guide: () => (mayConfirm() ? (open.changed() ? "変更を確認した" : "適用する") : undefined), run: confirm },
    { trigger: "Esc", guide: () => (open.now() && reached() ? "やめる" : undefined), run: drop },
  ]));

  return (
    <UndoContext value={{ flows: undo, allowed, go }}>
      <FocusScopeProvider scope={scope}>
        <div class="outline-none"
          ref={(element) => setRoot(() => element)}
          tabindex={-1}
          onKeyDown={(event: KeyboardEvent) => {
            // An edit goes on in the text, where the browser then types the key.
            if (open.now() && event.target === root() && isEdit(event)) drop();
          }}
        >
          <Show when={open.plan()}>
            {(plan) => (
              <PlannedBody session={p.session}
                referent={p.body}
                direction={open.now()?.direction ?? "back"}
                plan={plan()}
                changed={open.changed()}
                allowed={allowed()}
                onApply={confirm}
                onDrop={drop}
              />
            )}
          </Show>
          <div class="data-[behind]:hidden"
            data-behind={open.plan() ? "" : undefined}
          >
            {p.children}
          </div>
        </div>
      </FocusScopeProvider>
    </UndoContext>
  );
};

/** What is done in it, its popovers included, goes on the stack of `body`, which is read once. */
export const UndoScope = (p: ScopeProps) => {
  const stacks = useContext(UndoStacksContext);
  return stacks
    ? <WithUndo {...p} undo={stacks.of(untrack(() => p.body))}>{p.children}</WithUndo>
    : <>{p.children}</>;
};
