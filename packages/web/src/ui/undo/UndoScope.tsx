import { createEffect, createMemo, createSignal, flush, onSettled, untrack, useContext, type ParentProps } from "solid-js";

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
import { createKeptCaret } from "./createKeptCaret";
import { createOpenPlan } from "./createOpenPlan";
import type { Undo } from "./createUndoStacks";
import { showPlace } from "./showPlace";
import { applyGuide, UndoContext, undoGuide } from "./UndoContext";
import { UndoStacksContext } from "./UndoStacksProvider";

/** An input field has the undo of the browser. */
const inField = () => document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;

type ScopeProps = ParentProps<{ session: ClientSession; body: ReferentId }>;

const WithUndo = (p: ScopeProps & { undo: Undo }) => {
  const undo = untrack(() => p.undo);
  const open = createOpenPlan(undo);
  const offered = createMemo(() => ({ back: undo.plan("back", 1), forward: undo.plan("forward", 1) }));
  const read = () => [offered().back, offered().forward, ...[open.further()].filter((plan) => plan !== undefined)];
  // The page may show none of them, such as those of a removed section.
  useAggregates(() => read().flatMap(({ needs }) => needs));
  useWatches(() => read().flatMap(({ queries }) => queries));

  const [root, setRoot] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const scope = createFocusScope("group", root);
  const focus = useFocusTree();
  const mode = useEditMode();
  const readOnly = useReadOnly();
  const history = useHistoryScope();
  const ofPast = () => history.chosen() !== undefined && !history.comparing();
  // Also while the text is only read, as annotating is offered then.
  const allowed = () => (mode ? mode.writable() : !readOnly()) && !ofPast();
  createEffect(ofPast, (past) => {
    if (past && open.now()) open.drop();
  });

  const caret = createKeptCaret();
  const focusRoot = () => untrack(root)?.focus({ preventScroll: true });
  const close = () => {
    open.drop();
    flush();
    if (!caret.restore()) focusRoot();
  };
  const confirm = () => {
    const now = open.now();
    const planned = now && undo.plan(now.direction, { through: now.through });
    close();
    if (!now || !planned) return;
    const place = ChangedPlace.of(p.session, planned.views, planned.operations.flatMap(({ steps }) => steps));
    undo.apply(now.direction, { through: now.through });
    flush();
    // After a frame, as a block that comes back is drawn by then.
    requestAnimationFrame(() => {
      const element = untrack(root);
      if (element?.isConnected && planned.operations.length > 0) showPlace(element, place);
    });
  };
  const go = (direction: Direction) => {
    if (!open.now()) {
      caret.keep();
      // A draft is committed as the focus leaves it, which puts it on the stack.
      focusRoot();
      flush();
    }
    open.press(direction);
    if (!open.now()) close();
  };
  const reached = () => focus.lastWithin(scope) && !inField();
  const guideOf = (direction: Direction) => () => {
    if (!reached() || !allowed()) return undefined;
    const now = open.now();
    if (now) return open.goes(direction) ? (direction === now.direction ? `もう 1 件${undoGuide[direction]}` : "1 件減らす") : undefined;
    return offered()[direction].operations.length > 0 ? undoGuide[direction] : undefined;
  };
  const guideConfirm = () => {
    const now = open.now();
    // A button of the bar has Enter press it.
    if (!now || !reached() || !allowed() || document.activeElement instanceof HTMLButtonElement) return undefined;
    return applyGuide(now.direction, open.plan()?.operations.length ?? 0);
  };
  // The browser would undo in a text that is not shown.
  const blocks = () => open.now() !== undefined && reached();
  /** Whether the Enter that applied the plan is still held, which would go on as line breaks in the text. */
  let entering = false;
  onSettled(() => {
    const onKeyUp = () => {
      entering = false;
    };
    document.addEventListener("keyup", onKeyUp, true);
    return () => document.removeEventListener("keyup", onKeyUp, true);
  });
  // On the page, as the popovers of the body are at its end.
  onSettled(() => bindKeys(document, [
    { trigger: "Ctrl+Z", guide: guideOf("back"), blocks, run: () => go("back") },
    { trigger: "Ctrl+Shift+Z", guide: guideOf("forward"), blocks, run: () => go("forward") },
    { trigger: "Enter", guide: guideConfirm, blocks: () => entering, run: () => {
      entering = true;
      confirm();
    } },
    { trigger: "Esc", guide: () => (open.now() && reached() ? "やめる" : undefined), run: close },
  ]));

  const offeredNow = (direction: Direction) =>
    allowed() && (open.now() ? open.goes(direction) : offered()[direction].operations.length > 0);
  const controls = useContext(UndoStacksContext)?.controls;
  onSettled(() => controls?.show(untrack(() => p.body), { offered: offeredNow, go }));

  return (
    <UndoContext value={{ flows: undo, allowed, open, go, confirm, drop: close }}>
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
export const UndoScope = (p: ScopeProps) => {
  const context = useContext(UndoStacksContext);
  return context
    ? <WithUndo {...p} undo={context.stacks.of(untrack(() => p.body))}>{p.children}</WithUndo>
    : <>{p.children}</>;
};
