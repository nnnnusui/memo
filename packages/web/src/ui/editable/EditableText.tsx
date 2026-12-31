import { render, type JSX } from "@solidjs/web";
import { createEffect, createSignal, getOwner, onSettled, runWithOwner, Show, type Accessor } from "solid-js";

import { cn } from "@/web/fn/cn";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import type { TextMark } from "@/web/notes/Referents";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";
import type { LineStyle } from "@/core/domain/editing/TextChunk";
import { BubbleMenu } from "@/web/ui/bubbleMenu";
import { bindKeys } from "@/web/ui/keyGuide";
import { Icon } from "@/web/ui/icon";
import { annotateIcon, editDoneIcon, editIcon } from "@/web/ui/icon/names";
import { editToggleLabel, useEditMode } from "@/web/ui/EditScope";
import { Polymorphic } from "@/web/ui/render/Polymorphic";
import type { StatusActions } from "@/web/ui/RejectionActions";
import popIn from "@/web/ui/popIn.module.css";
import { StyleFocusedGroup } from "@/web/ui/style/StyleFocusedGroup";
import { StyleTextBox } from "@/web/ui/style/StyleTextBox";
import { StyleSelectionToolbarButton } from "@/web/ui/style/StyleSelectionToolbarButton";

import { DomText, type TextSelectionOffsets } from "./domText";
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
    const anchor = before[offset - 1];
    if (!anchor) return 0;
    const found = VisibleText.indexOf(after, anchor.ref);
    return found === -1 ? Math.min(offset, after.length) : found + 1;
  };
  return { anchor: one(selection.anchor), focus: one(selection.focus) };
};

/**
 * - While the draft is clean the element shows `chars`. Typing makes it dirty, and the browser then edits the element
 *   freely until the draft is committed, never during IME composition. On commit the element is rebuilt from the model,
 *   with the selection kept where it was.
 * - Changes from elsewhere wait while the draft is dirty. While the element holds the selection they rebuild it;
 *   otherwise they update the runs in place, so that an open tooltip stays open.
 * - What only a status shows, and the mark of a line, are not part of the text.
 * - `tip` is built once per span and given the marks as they change, so that a tooltip keeps its state while the text
 *   around it updates.
 * - `onEdit` gets the characters that the draft started from and the new text.
 * - The browser's own undo is off, as it would replay edits on rebuilt nodes.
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
  onEdit: (base: readonly VisibleChar[], next: string) => void;
  onAnnotate: (from: VisibleChar, to: VisibleChar) => void;
  /**
   * Called when Backspace is pressed, not held, in the empty text, after the draft is committed. A space or a line
   * break counts as a character. A held one does not call it, so that holding it to clear the text stops at the empty
   * text.
   */
  onBackspaceEmpty?: (() => void) | undefined;
}) {
  let element: HTMLElement | undefined;
  let dispose: (() => void) | undefined;
  /** The characters that the draft started from; `null` while the draft is clean. */
  let base: readonly VisibleChar[] | null = null;
  /** Whether the element still holds a committed draft, which the next sync replaces by the model's text. */
  let committed = false;
  /** A selection to annotate once the draft it was made in is committed and the model has its characters. */
  let pendingAnnotation: { start: number; end: number } | undefined;
  let composing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const [shown, setShown] = createSignal<Shown>({ chars: [], marks: [], status: noStatus, lineStyles: noLineStyles });
  const [resync, setResync] = createSignal(0);
  // Whether a draft is being typed, which hides the placeholder before the draft is committed.
  const [drafting, setDrafting] = createSignal(false);
  const placeholder = () =>
    (props.placeholder !== undefined && !drafting() && shown().chars.length === 0 ? props.placeholder : undefined);
  const readOnly = useReadOnly();
  const mode = useEditMode();
  // Annotating changes the text's links rather than the text, so it is offered whenever the user may write.
  const mayAnnotate = () => (mode ? mode.writable() : !readOnly());

  const owner = getOwner();
  /**
   * In a root of their own, which clears what the browser added on disposal. The root belongs to this component, which
   * disposes it with itself, since it is made in an effect, which has no owner.
   */
  const mount = (onDrawn: () => void = () => {}) => {
    const target = element;
    if (!target) return;
    dispose?.();
    dispose = runWithOwner(owner, () =>
      render(() => <TextRuns shown={shown()} tip={props.tip} actions={props.actions} editable onDrawn={onDrawn} />, target));
  };

  const annotate = (chars: readonly VisibleChar[], start: number, end: number) => {
    const from = chars[start];
    const to = chars[end - 1];
    if (from && to) props.onAnnotate(from, to);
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
      if (!committed && !selection && dispose) {
        setShown(next);
        return;
      }
      // A committed draft is the text the model now has, so its offsets stay; otherwise the selection follows the
      // characters it was after.
      const restore = selection && !committed ? carry(selection, shown().chars, chars) : selection;
      committed = false;
      setShown(next);
      const target = element;
      mount(() => {
        const active = document.activeElement;
        // The body has the focus while it moves by a press on another text, which selecting would take it back from.
        if (!restore || active === document.body) return;
        // Selecting takes the focus, also from a toolbar that it has moved into since.
        DomText.select(target, restore);
        if (active instanceof HTMLElement && active !== document.activeElement) active.focus();
      });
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
    committed = true;
    props.onEdit(from, DomText.readText(element));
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
      return mayAnnotate() && shown().chars.length > 0 && selection?.isCollapsed === true && target.contains(selection.anchorNode);
    };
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
    ]);
  });

  const scheduleCommit = () => {
    clearTimeout(timer);
    timer = setTimeout(commit, idleCommitMs);
  };

  return (
    <BubbleMenu>
      <Polymorphic
        class={cn(
          "bg-base/60 data-[read-only]:bg-transparent rounded outline-none focus:ring-1 focus:ring-link/60",
          // Laid over the empty text, so that the caret stays at its start.
          "relative data-[placeholder]:before:absolute data-[placeholder]:before:inset-x-2 data-[placeholder]:before:top-2",
          "data-[placeholder]:before:content-[attr(data-placeholder)] data-[placeholder]:before:text-dim/60",
          "data-[placeholder]:before:pointer-events-none",
        )}
        as={[StyleTextBox, BubbleMenu.Target, "div"]}
        ref={(it: HTMLElement) => (element = it)}
        contenteditable={readOnly() ? "false" : "plaintext-only"}
        data-read-only={readOnly() ? "" : undefined}
        spellcheck={false}
        data-placeholder={placeholder()}
        data-testid="editable-text"
        onBeforeInput={(event: InputEvent) => {
          if (!own(event)) return;
          if (event.inputType === "historyUndo" || event.inputType === "historyRedo") event.preventDefault();
        }}
        onInput={(event: Event) => {
          if (!own(event)) return;
          base ??= shown().chars;
          setDrafting(true);
          if (!composing) scheduleCommit();
        }}
        onCompositionStart={(event: CompositionEvent) => {
          if (!own(event)) return;
          composing = true;
          setDrafting(true);
          clearTimeout(timer);
        }}
        onCompositionEnd={(event: CompositionEvent) => {
          if (!own(event)) return;
          composing = false;
          scheduleCommit();
        }}
        onPointerUp={(event: PointerEvent) => {
          if (own(event)) commit();
        }}
        onKeyDown={(event: KeyboardEvent) => {
          if (!own(event)) return;
          if (navigationKeys.has(event.key)) commit();
        }}
        onBlur={commit}
      />
      <Show when={mayAnnotate()}>
      <BubbleMenu.Content
        class={cn(
          // Inverted colors and a short pop-in have it noticed when it appears over the text.
          "bg-main shadow-lg shadow-black/50 rounded-lg",
          popIn.popIn,
          "flex items-center gap-0.5",
          "text-[var(--color-base)]",
          "data-[side=bottom]:[--pop-in-from:-4px]",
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
  );
}
