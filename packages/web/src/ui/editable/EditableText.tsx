import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, flush, onSettled, Show, untrack, type Accessor } from "solid-js";

import { cn } from "@/web/fn/cn";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import type { TextMark } from "@/web/notes/Referents";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";
import type { LineStyle } from "@/core/domain/editing/TextChunk";
import { BubbleMenu } from "@/web/ui/bubbleMenu";
import { bindKeys, useKeyGuide } from "@/web/ui/keyGuide";
import { Icon } from "@/web/ui/icon";
import { annotateIcon, editDoneIcon, editIcon } from "@/web/ui/icon/names";
import { editToggleLabel, useEditMode } from "@/web/ui/EditScope";
import { createFocusScope, FocusScopeProvider, useFocusTree } from "@/web/ui/focus";
import { Polymorphic } from "@/web/ui/render/Polymorphic";
import type { StatusActions } from "@/web/ui/RejectionActions";
import popIn from "@/web/ui/popIn.module.css";
import { SummonedTipContext, tipAttribute } from "@/web/ui/SummonedTip";
import { StyleFocusedGroup } from "@/web/ui/style/StyleFocusedGroup";
import { StyleTextBox } from "@/web/ui/style/StyleTextBox";
import { StyleSelectionToolbarButton } from "@/web/ui/style/StyleSelectionToolbarButton";
import { undoGuide, useUndo } from "@/web/ui/undo/UndoContext";

import { DomText, type TextSelectionOffsets } from "./domText";
import { MarkEdge } from "./markEdge";
import { tipAtCaret, tipsIn, tipToward } from "./tipsIn";
import { noLineStyles, noStatus, TextRuns, type Shown, type ShownStatus } from "./TextRuns";

/** Of a pause in typing. */
const idleCommitMs = 700;

/** The caret moving commits the draft. */
const navigationKeys = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);

/** Each end goes right after the same character, so that edits from elsewhere do not push the selection around. */
const carry = (
  selection: TextSelectionOffsets,
  before: readonly VisibleChar[],
  after: readonly VisibleChar[],
): TextSelectionOffsets => {
  const one = (offset: number) => {
    if (offset === 0) return 0;
    const anchor = before[offset - 1];
    const found = anchor ? VisibleText.indexOf(after, anchor.ref) : -1;
    return found === -1 ? Math.min(offset, after.length) : found + 1;
  };
  return { anchor: one(selection.anchor), focus: one(selection.focus) };
};

/**
 * - While the draft is clean the element shows `chars`. Typing makes it dirty, and the browser then edits the element
 *   freely until the draft is committed, never during IME composition. On commit the element is rebuilt from the model,
 *   with the selection kept where it was.
 * - Changes from elsewhere wait while the draft is dirty. While the element holds the selection they rebuild it;
 *   otherwise, or while the focus is in a tooltip of it, they update the runs in place, so that the tooltip stays open.
 * - What only a status shows, and the mark of a line, are not part of the text.
 * - `tip` is built once per span and given the marks as they change, so that a tooltip keeps its state while the text
 *   around it updates.
 * - `onEdit` gets the characters that the draft started from, the new text and where the caret was after the last
 *   input, and returns the characters of the new text.
 * - The browser's own undo is off, as it would replay edits on rebuilt nodes. That of the body around takes its place.
 * - While it is only read it is a stop of Tab, and the arrow keys choose among its tooltips in place of a caret.
 * - The toolbar shows whenever the user of the nearest `EditMode` may write, also while the text is read-only.
 */
export function EditableText(props: {
  chars: readonly VisibleChar[];
  marks: readonly TextMark[];
  status?: ShownStatus | undefined;
  actions?: StatusActions;
  placeholder?: string | undefined;
  /** By the line break that ends each line. */
  lineStyles?: Readonly<Record<string, LineStyle>> | undefined;
  levelOf?: Shown["levelOf"];
  tip: (marks: Accessor<readonly TextMark[]>) => JSX.Element;
  onEdit: (base: readonly VisibleChar[], next: string, caret: number | undefined) => readonly VisibleChar[];
  onAnnotate: (from: VisibleChar, to: VisibleChar) => void;
  /**
   * Called when Backspace is pressed, not held, in the empty text, after the draft is committed. A space or a line
   * break counts as a character. A held one does not call it, so that holding it to clear the text stops at the empty
   * text.
   */
  onBackspaceEmpty?: (() => void) | undefined;
}) {
  let element: HTMLElement | undefined;
  /** As the element was drawn last. `undefined` until it is. */
  let drawn: readonly VisibleChar[] | undefined;
  /** The characters that the draft started from; `null` while the draft is clean. */
  let base: readonly VisibleChar[] | null = null;
  /** As of the last input of the draft. */
  let caret: number | undefined;
  /** Of a committed draft that the element still holds, which the next sync replaces by the model's text. */
  let committed: readonly VisibleChar[] | undefined;
  /** A selection to annotate once the draft it was made in is committed and the model has its characters. */
  let pendingAnnotation: { start: number; end: number } | undefined;
  /** Where the selection was as the focus went into a tooltip, for a text drawn in part since. */
  let left: TextSelectionOffsets | undefined;
  let composing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const [shown, setShown] = createSignal<Shown>({ chars: [], marks: [], status: noStatus, lineStyles: noLineStyles });
  /** A new one draws the text anew. */
  const [drawing, setDrawing] = createSignal<{ onDrawn: () => void }>();
  const [resync, setResync] = createSignal(0);
  // Whether a draft is being typed, which hides the placeholder before the draft is committed.
  const [drafting, setDrafting] = createSignal(false);
  const placeholder = () =>
    (props.placeholder !== undefined && !drafting() && props.chars.length === 0 ? props.placeholder : undefined);
  const [region, setRegion] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  // Of its own, so that what opens from the text comes before the toolbar of its block.
  const scope = createFocusScope("region", region);
  const focus = useFocusTree();
  const keyGuide = useKeyGuide();
  const [summoned, setSummoned] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const dismiss = () => setSummoned(undefined);
  const readOnly = useReadOnly();
  const mode = useEditMode();
  const undo = useUndo();
  // Annotating changes the text's links rather than the text, so it is offered whenever the user may write.
  const mayAnnotate = () => (mode ? mode.writable() : !readOnly());

  const annotate = (chars: readonly VisibleChar[], start: number, end: number) => {
    const from = chars[start];
    const to = chars[end - 1];
    if (from && to) props.onAnnotate(from, to);
  };

  /** As of now, since the text is not drawn anew as the focus moves. */
  const inTooltip = () => untrack(() => focus.within(scope) && focus.popover()?.getAttribute("role") === "tooltip");

  /** For Ctrl going down in a text being edited. */
  const summonAtCaret = () => {
    if (element?.isContentEditable && document.activeElement === element) setSummoned(() => element && tipAtCaret(element));
  };

  createEffect(
    () => ({
      chars: props.chars,
      marks: props.marks,
      status: props.status ?? noStatus,
      lineStyles: props.lineStyles ?? noLineStyles,
      levelOf: props.levelOf,
      resync: resync(),
    }),
    ({ chars, marks, status, lineStyles, levelOf }) => {
      if (!element || base !== null) return;
      const next = { chars, marks, status, lineStyles, levelOf };
      const selection = DomText.selectionOf(element);
      const before = drawn;
      drawn = chars;
      left &&= carry(left, committed ?? before ?? [], chars);
      if (!committed && before && (!selection || inTooltip())) {
        setShown(next);
        return;
      }
      const restore = selection && carry(selection, committed ?? before ?? [], chars);
      committed = undefined;
      setShown(next);
      const target = element;
      // Drawing anew removes only what was drawn, not what the browser added.
      target.textContent = "";
      setDrawing({ onDrawn: () => {
        const active = document.activeElement;
        // The body has the focus while it moves by a press on another text, which selecting would take it back from.
        if (!restore || active === document.body) return;
        // Selecting takes the focus, also from a toolbar that it has moved into since.
        DomText.select(target, restore);
        if (active instanceof HTMLElement && active !== document.activeElement) active.focus();
        // The marked text that was summoned is drawn anew too.
        if (keyGuide?.ctrlDown()) summonAtCaret();
      } });
      if (pendingAnnotation) {
        const { start, end } = pendingAnnotation;
        pendingAnnotation = undefined;
        annotate(chars, start, end);
      }
    },
  );

  const commit = () => {
    clearTimeout(timer);
    if (!element || base === null || composing) return;
    const from = base;
    base = null;
    committed = props.onEdit(from, DomText.readText(element), caret);
    setDrafting(false);
    // Rebuilds the element even when this commit changed nothing, and shows what arrived meanwhile.
    setResync((n) => n + 1);
  };

  /**
   * Solid hands the events of a portal to the elements around where it is rendered, so those of a tooltip of a mark,
   * such as typing in an input in it, would otherwise reach the text.
   */
  const own = (event: Event) => event.target instanceof Node && element?.contains(event.target) === true;

  // A draft is committed as the text becomes read-only, so that what was typed is kept.
  createEffect(readOnly, (read) => {
    if (read) commit();
  });

  onSettled(() => {
    const target = element;
    if (!target) return;
    const removable = () => props.onBackspaceEmpty && !composing && !readOnly() && DomText.readText(target) === "";
    const mayExtend = () => {
      const selection = document.getSelection();
      return !readOnly() && mayAnnotate() && props.chars.length > 0 && selection?.isCollapsed === true && target.contains(selection.anchorNode);
    };
    // With characters selected the arrow keys are the browser's.
    const mayChoose = () => readOnly() && document.getSelection()?.isCollapsed !== false && tipsIn(target).length > 0;
    return bindKeys(target, [
      { trigger: "クリック", guide: () => (readOnly() || document.activeElement === target ? undefined : "編集する") },
      { trigger: "Enter", guide: () => (readOnly() ? undefined : "改行") },
      { trigger: "Shift+←→", guide: () => (mayExtend() ? "選択して操作を開く" : undefined) },
      {
        trigger: "Backspace",
        guide: () => (removable() ? "空のブロックを削除" : undefined),
        run: (event) => {
          if (event.repeat) return;
          commit();
          props.onBackspaceEmpty?.();
        },
      },
      {
        trigger: "←→",
        keys: ["ArrowLeft", "ArrowRight"],
        guide: () => (mayChoose() ? "注釈を選ぶ" : undefined),
        run: ({ key }) => {
          const next = tipToward(target, summoned(), key === "ArrowRight" ? 1 : -1);
          setSummoned(() => next);
          next?.scrollIntoView({ block: "nearest" });
        },
      },
      // A draft is not among what can be undone until it is committed.
      {
        trigger: "Ctrl+Z",
        guide: () => (base !== null && undo?.allowed() ? undoGuide.back : undefined),
        run: () => {
          commit();
          undo?.go("back");
        },
      },
      // Committing it leaves nothing to redo.
      { trigger: "Ctrl+Shift+Z", guide: () => undefined, blocks: () => base !== null, run: () => {} },
      { trigger: "Esc", guide: () => (readOnly() && summoned() ? "注釈の表示を閉じる" : undefined) },
    ]);
  });

  createEffect(() => ({ down: keyGuide?.ctrlDown() === true, read: readOnly() }), ({ down, read }) => {
    if (read) return;
    if (down) summonAtCaret();
    else dismiss();
  });
  createEffect(() => [readOnly(), focus.holds(scope)], dismiss);

  onSettled(() => focus.offer(scope, {
    guide: () => {
      const tip = element && !readOnly() && document.activeElement === element ? tipAtCaret(element) : undefined;
      return tip?.getAttribute(tipAttribute) ?? undefined;
    },
    open: () => {
      // The focus leaving the text would commit the draft, which draws the text anew and closes the tooltip.
      commit();
      flush();
      summonAtCaret();
      flush();
      return dismiss;
    },
  }));

  const scheduleCommit = () => {
    clearTimeout(timer);
    timer = setTimeout(commit, idleCommitMs);
  };

  return (
    <FocusScopeProvider scope={scope}>
    <SummonedTipContext value={{ element: summoned, dismiss }}>
    <BubbleMenu>
      <Polymorphic
        class={cn(
          "bg-base/60 data-[read-only]:bg-transparent rounded outline-none focus-visible:ring-1 focus-visible:ring-link/60",
          // Laid over the empty text, so that the caret stays at its start.
          "relative data-[placeholder]:before:absolute data-[placeholder]:before:inset-x-2 data-[placeholder]:before:top-2",
          "data-[placeholder]:before:content-[attr(data-placeholder)] data-[placeholder]:before:text-dim/60",
          "data-[placeholder]:before:pointer-events-none",
        )}
        as={[StyleTextBox, BubbleMenu.Target, "div"]}
        ref={(it: HTMLElement) => {
          element = it;
          setRegion(() => it);
        }}
        // While it is edited too, as it would lose the focus if this went before the text is made editable.
        tabindex={props.chars.length > 0 ? 0 : undefined}
        contenteditable={readOnly() ? "false" : "plaintext-only"}
        data-read-only={readOnly() ? "" : undefined}
        spellcheck={false}
        data-placeholder={placeholder()}
        data-testid="editable-text"
        onBeforeInput={(event: InputEvent) => {
          if (!own(event)) return;
          if (event.inputType === "historyUndo" || event.inputType === "historyRedo") event.preventDefault();
          else if (element && !composing && MarkEdge.atSelection.has(event.inputType)) MarkEdge.stepOut(element);
        }}
        onInput={(event: Event) => {
          if (!own(event)) return;
          base ??= drawn ?? [];
          caret = element && DomText.selectionOf(element)?.focus;
          setDrafting(true);
          if (composing) return;
          if (element) MarkEdge.settle(element);
          scheduleCommit();
        }}
        onCompositionStart={(event: CompositionEvent) => {
          if (!own(event)) return;
          composing = true;
          base ??= drawn ?? [];
          if (element) MarkEdge.stepOut(element);
          setDrafting(true);
          clearTimeout(timer);
        }}
        onCompositionEnd={(event: CompositionEvent) => {
          if (!own(event)) return;
          composing = false;
          if (element) MarkEdge.settle(element);
          scheduleCommit();
        }}
        onPointerUp={(event: PointerEvent) => {
          if (own(event)) commit();
        }}
        onKeyDown={(event: KeyboardEvent) => {
          if (!own(event)) return;
          if (navigationKeys.has(event.key)) commit();
        }}
        onFocus={(event: FocusEvent) => {
          if (!own(event) || !element || !left) return;
          DomText.select(element, left);
          left = undefined;
        }}
        onBlur={(event: FocusEvent) => {
          if (!own(event)) return;
          commit();
          const { relatedTarget: to } = event;
          left = element && to instanceof Element && to.closest("[role=tooltip]") ? DomText.selectionOf(element) : undefined;
        }}
      >
        <Show when={drawing()} keyed>
          {({ onDrawn }) => <TextRuns shown={shown()} tip={props.tip} actions={props.actions} editable onDrawn={onDrawn} />}
        </Show>
      </Polymorphic>
      <Show when={mayAnnotate()}>
      <BubbleMenu.Content
        class={cn(
          // Inverted colors and a short pop-in have it noticed when it appears over the text.
          "bg-main shadow-lg shadow-black/50 rounded-lg",
          popIn.popIn,
          "flex items-center gap-0.5",
          "text-[var(--color-base)]",
          "data-[side=bottom]:[--pop-in-from:-4px]",
          "data-[faint]:opacity-15 data-[faint]:hover:opacity-100 data-[outer]:opacity-0 transition-opacity",
          "data-[outer]:pointer-events-none",
        )}
        as={StyleFocusedGroup}
        aria-label="選択範囲の操作"
      >
        <BubbleMenu.Item as={StyleSelectionToolbarButton}
          value="annotate"
          aria-label="注釈を付ける"
          title="注釈を付ける"
          onApply={(selection) => {
            if (base === null) return annotate(props.chars, selection.start, selection.end);
            pendingAnnotation = { start: selection.start, end: selection.end };
            commit();
          }}
        >
          <Icon icon={annotateIcon} />
        </BubbleMenu.Item>
        <Show when={mode?.writable() ? mode : undefined}>
          {(current) => (
            <BubbleMenu.Item as={StyleSelectionToolbarButton}
              value="edit"
              aria-label={editToggleLabel(current())}
              title={current().editing() ? "編集を終える" : "編集する"}
              onApply={() => current().setEditing(!current().editing())}
            >
              <Icon icon={current().editing() ? editDoneIcon : editIcon} />
            </BubbleMenu.Item>
          )}
        </Show>
      </BubbleMenu.Content>
      </Show>
    </BubbleMenu>
    </SummonedTipContext>
    </FocusScopeProvider>
  );
}
