import { render, type JSX } from "@solidjs/web";
import { createEffect, createSignal, For, getOwner, Match, onSettled, runWithOwner, Show, Switch, type Accessor, type ParentProps } from "solid-js";

import { cn } from "@/web/fn/cn";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import type { TextMark } from "@/web/notes/Referents";
import type { CharStatus, EditStatus, RejectedEdit, StatusOnly } from "@/web/text/EditStatus";
import { LineMarks, type LineMark } from "@/web/text/LineMarks";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";
import type { LineStyle } from "@/core/domain/editing/TextChunk";
import { BubbleMenu } from "@/web/ui/bubbleMenu";
import { Icon } from "@/web/ui/icon";
import { annotateIcon, editDoneIcon, editIcon } from "@/web/ui/icon/names";
import { editToggleLabel, useEditMode } from "@/web/ui/EditScope";
import { Polymorphic } from "@/web/ui/render/Polymorphic";
import { RejectionActions, type StatusActions } from "@/web/ui/RejectionActions";
import { TextTip } from "@/web/ui/TextTip";

import { DomText, statusOnlyAttribute, type TextSelectionOffsets } from "./domText";
import { StyleRef } from "@/core/domain/model/Vocabulary";

/** How long typing must pause before the draft is committed. */
const idleCommitMs = 700;

/** Keys that move the caret, which commits the draft as the pointer does. */
const navigationKeys = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);

/**
 * A run of characters covered by the same marks and of the same status, keyed by its first character, its marks and
 * its status; what is shown only for a status, keyed by its own key; or the mark of a styled line at its start.
 */
type Item
  = | { kind: "run"; key: string; text: string; marks: TextMark[]; status: CharStatus | undefined }
    | { kind: "statusOnly"; key: string; item: StatusOnly }
    | { kind: "line"; key: string; mark: LineMark };

const statusKeyOf = (status: CharStatus | undefined): string =>
  status === undefined ? "" : status.kind === "rejected" ? `rejected:${status.rejection.id}` : status.kind;

const keyOf = (marks: readonly TextMark[], status: CharStatus | undefined): string =>
  `${marks.map((mark) => mark.link.id).join("\n")}|${statusKeyOf(status)}`;

/**
 * Splits `chars` into runs covered by the same marks and of the same status, with what is shown only for a status
 * between them, after the character it follows, and the mark of each styled line at its start, before them. A mark
 * whose ends are not both visible, or are out of order after a move, is left out: how to render such spans is still
 * open.
 */
const itemsOf = (
  chars: readonly VisibleChar[],
  marks: readonly TextMark[],
  status: EditStatus,
  lines: readonly LineMark[],
): Item[] => {
  const covering = chars.map(() => [] as TextMark[]);
  for (const mark of marks) {
    if (mark.start < 0 || mark.end < mark.start) continue;
    for (let index = mark.start; index <= mark.end; index++) covering[index]?.push(mark);
  }
  const after = new Map<number, StatusOnly[]>();
  for (const item of status.statusOnly) after.set(item.after, [...(after.get(item.after) ?? []), item]);
  const lineAfter = new Map(lines.map((mark) => [mark.after, mark]));
  const items: Item[] = [];
  const addStatusOnly = (index: number) => {
    const line = lineAfter.get(index);
    if (line) items.push({ kind: "line", key: line.key, mark: line });
    for (const item of after.get(index) ?? []) items.push({ kind: "statusOnly", key: item.key, item });
  };
  addStatusOnly(-1);
  chars.forEach((char, index) => {
    const own = covering[index] ?? [];
    const charStatus = status.chars[index];
    const last = items.at(-1);
    if (last?.kind === "run" && keyOf(last.marks, last.status) === keyOf(own, charStatus)) last.text += char.text;
    else {
      const key = `${char.ref.piece}:${char.ref.offset}|${keyOf(own, charStatus)}`;
      items.push({ kind: "run", key, text: char.text, marks: own, status: charStatus });
    }
    addStatusOnly(index);
  });
  return items;
};

/** How the text a rejected edit wrote, and the text a rejected removal named, are shown. */
const rejectedWriteClass = "text-accent line-through decoration-dim";
const rejectedRemovalClass = "text-dim line-through decoration-accent";
/**
 * An annotated span: fainter with a dotted underline while the client's own link to it is pending, and in the warning
 * color with a wavy underline once it is rejected.
 */
const markClass = [
  "rounded-sm bg-link/20 underline decoration-link underline-offset-4",
  "data-[state=pending]:bg-link/10 data-[state=pending]:decoration-dotted",
  "data-[state=rejected]:bg-accent/15 data-[state=rejected]:decoration-accent data-[state=rejected]:decoration-wavy",
].join(" ");

/** The status of the marks over a run: rejected when one of them is, otherwise pending when one of them is. */
const markStatusOf = (marks: readonly TextMark[]): "rejected" | "pending" | undefined => {
  if (marks.some((mark) => mark.status?.kind === "rejected")) return "rejected";
  return marks.some((mark) => mark.status?.kind === "pending") ? "pending" : undefined;
};
/** Pending text, faded with a dotted underline, on an element with `data-status="pending"`. */
const pendingClass = [
  "data-[status=pending]:opacity-60 data-[status=pending]:underline data-[status=pending]:decoration-dotted",
  "data-[status=pending]:decoration-dim data-[status=pending]:underline-offset-4",
].join(" ");

/** Text of a rejected edit, which shows the buttons of the rejection in a popover while it is hovered. */
const Rejected = (p: ParentProps<{
  rejection: RejectedEdit;
  actions: StatusActions;
  class: string;
  status: string;
  marked?: boolean;
}>) => (
  <TextTip class={p.class}
    tip={<RejectionActions rejection={p.rejection} actions={p.actions} />}
    pinnable={false}
    compact
  >
    <span class="data-[marked]:bg-link/20 data-[marked]:rounded-sm"
      data-status={p.status}
      data-marked={p.marked}
    >
      {p.children}
    </span>
  </TextTip>
);

/**
 * What is shown only for a status: removed text not yet accepted, struck through, and a rejected write's text, in
 * the warning color struck through in gray. It cannot be edited or selected, and is not part of the text.
 */
const StatusOnlyView = (p: { item: StatusOnly; actions: StatusActions }) => {
  const attributes = { [statusOnlyAttribute]: "", contenteditable: "false" } as const;
  const item = () => p.item;
  return (
    <Show
      when={item().kind === "rejectedWrite" ? item() as Extract<StatusOnly, { kind: "rejectedWrite" }> : undefined}
      fallback={<s {...attributes} class="select-none text-dim" title="削除を送信中">{item().text}</s>}
    >
      {(write) => (
        <span {...attributes} class="select-none">
          <Rejected class={rejectedWriteClass}
            rejection={write().rejection}
            actions={p.actions}
            status="rejectedWrite"
          >
            {write().text}
          </Rejected>
        </span>
      )}
    </Show>
  );
};

/**
 * Where a selection of `before` belongs in `after`: each end right after the same character, so that edits from
 * elsewhere do not push it around.
 */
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

type Shown = {
  chars: readonly VisibleChar[];
  marks: readonly TextMark[];
  status: EditStatus;
  lineStyles: Readonly<Record<string, LineStyle>>;
};

const noStatus: EditStatus = { chars: [], statusOnly: [] };
const noLineStyles: Readonly<Record<string, LineStyle>> = {};

/** What the mark of a line shows, by its style: a bullet for a list item, a bar for a quote, and a circle otherwise. */
const lineGlyph = (style: StyleRef): string => {
  if (StyleRef.is(style, "list")) return "•";
  return StyleRef.is(style, "quote") ? "│" : "◦";
};

/** The mark of a styled line, at its start. Like what a status shows, it is not part of the text. */
const LineMarkView = (p: { mark: LineMark }) => (
  <span class="select-none pr-1 text-dim" {...{ [statusOnlyAttribute]: "" }} contenteditable="false" data-line-style={p.mark.style}>
    {lineGlyph(p.mark.style)}
  </span>
);

const noActions: StatusActions = { resend: () => {}, discard: () => {}, describe: () => "" };

/**
 * The annotated runs of the shown text, with the placeholder that shows an empty last line. `onDrawn` is called once
 * they are in the DOM, which is later than rendering them.
 */
const Runs = (p: {
  shown: Shown;
  tip: (marks: Accessor<readonly TextMark[]>) => JSX.Element;
  actions: StatusActions;
  onDrawn: () => void;
}) => {
  const items = () => itemsOf(p.shown.chars, p.shown.marks, p.shown.status, LineMarks.of(p.shown.chars, p.shown.lineStyles));
  onSettled(() => p.onDrawn());
  return (
    <>
      {/* Keyed by content rather than by object, so that an open tooltip stays open when other text changes. */}
      <For each={items()} keyed={(item) => item.key}>
        {(item) => (
          <Show
            when={item().kind === "run" ? item() as Extract<Item, { kind: "run" }> : undefined}
            fallback={(
              <Show
                when={item().kind === "line" ? item() as Extract<Item, { kind: "line" }> : undefined}
                fallback={<StatusOnlyView item={(item() as Extract<Item, { kind: "statusOnly" }>).item} actions={p.actions} />}
              >
                {(line) => <LineMarkView mark={line().mark} />}
              </Show>
            )}
          >
            {(run) => {
              const marked = () => run().marks.length > 0;
              const rejection = () => {
                const status = run().status;
                return status?.kind === "rejected" ? status.rejection : undefined;
              };
              const pending = () => run().status?.kind === "pending";
              return (
                <Switch>
                  <Match when={rejection()}>
                    {(rejected) => (
                      <Rejected class={rejectedRemovalClass}
                        marked={marked()}
                        rejection={rejected()}
                        actions={p.actions}
                        status="rejected"
                      >
                        {run().text}
                      </Rejected>
                    )}
                  </Match>
                  <Match when={marked()}>
                    <TextTip class={markClass}
                      state={markStatusOf(run().marks)}
                      tip={p.tip(() => run().marks)}
                      pinnable={false}
                    >
                      <span class={pendingClass}
                        data-status={pending() ? "pending" : undefined}
                      >{run().text}</span>
                    </TextTip>
                  </Match>
                  <Match when={true}>
                    <span class={pendingClass}
                      data-status={pending() ? "pending" : undefined}
                    >{run().text}</span>
                  </Match>
                </Switch>
              );
            }}
          </Show>
        )}
      </For>
      <Show when={p.shown.chars.at(-1)?.text === "\n"}>
        <br />
      </Show>
    </>
  );
};

/**
 * The text of a text chunk, edited in place with its annotations shown. While the draft is clean the element shows
 * `chars`; typing makes it dirty, and the browser then edits the element freely until the draft is committed: when
 * typing pauses, when the element loses focus, when the caret is moved by the pointer or a navigation key, and never
 * during IME composition. On commit, `onEdit` gets the characters the draft started from and the new text, and the
 * element is rebuilt from the model with the selection kept where it was.
 *
 * Changes from elsewhere wait while the draft is dirty. While the element holds the selection they rebuild it with
 * the selection after the same characters; otherwise they update the runs in place, so an open tooltip stays open.
 * The status of the client's own edits is shown in the text: pending text faded, removals not yet accepted struck
 * through, rejected writes in the warning color struck through in gray, and the text of rejected removals dimmed and
 * struck through in the warning color, each showing in a popover while hovered the buttons to send it again or discard
 * it; what only a status shows is not part of the text. A line `lineStyles` gives a kind starts with its mark, such as a
 * bullet for a list item, which is not part of the text either. An empty text shows `placeholder` until something is
 * typed.
 * Hovering an annotated span shows `tip` of its marks, built once per span and given the marks as they change, so a
 * tooltip keeps its state while the text around it updates; selecting text shows a toolbar whose button passes the
 * first and last characters of the selection to `onAnnotate`. The browser's own undo is off, as it would replay edits
 * on rebuilt nodes. While `useReadOnly()` is, the text is not editable; a draft is committed as it becomes read-only.
 * The toolbar shows whenever the user of the nearest `EditMode` may write, with a button that switches it, a pen or a
 * check, after the one that annotates. Backspace pressed in an empty text, a space or a line break counting as a
 * character, commits the draft and calls `onBackspaceEmpty`; a held Backspace, repeating, does not, so that holding it
 * to clear the text stops at the empty text.
 */
export function EditableText(props: {
  chars: readonly VisibleChar[];
  marks: readonly TextMark[];
  /** The status of the client's own edits, shown in the text; none by default. */
  status?: EditStatus | undefined;
  /** What the buttons of a rejected edit do. */
  actions?: StatusActions;
  /** What an empty text shows until something is typed, such as 見出し; nothing by default. */
  placeholder?: string | undefined;
  /** The kinds of the lines, by the line break that ends each, shown as a mark at the start of the line; none by default. */
  lineStyles?: Readonly<Record<string, LineStyle>> | undefined;
  tip: (marks: Accessor<readonly TextMark[]>) => JSX.Element;
  onEdit: (base: readonly VisibleChar[], next: string) => void;
  onAnnotate: (from: VisibleChar, to: VisibleChar) => void;
  /** Called when Backspace is pressed, not held, in an empty text, such as to remove its block. */
  onBackspaceEmpty?: (() => void) | undefined;
}) {
  let element: HTMLElement | undefined;
  let dispose: (() => void) | undefined;
  /** The characters the draft started from; `null` while the draft is clean. */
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
   * Renders the runs into the element in a root of their own, which clears what the browser added on disposal. The
   * root belongs to this component, which disposes it with itself, since it is made in an effect, which has no owner.
   */
  const mount = (onDrawn: () => void = () => {}) => {
    const target = element;
    if (!target) return;
    dispose?.();
    dispose = runWithOwner(owner, () =>
      render(() => <Runs shown={shown()} tip={props.tip} actions={props.actions ?? noActions} onDrawn={onDrawn} />, target));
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
      resync: resync(),
    }),
    ({ chars, marks, status, lineStyles }) => {
      if (!element || base !== null) return;
      const next = { chars, marks, status, lineStyles };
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
        if (restore) DomText.select(target, restore);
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
   * Whether `event` comes from the text itself. Solid hands the events of a portal to the elements around where it is
   * rendered, so those of a tooltip of a mark, such as typing in an input in it, would otherwise reach the text.
   */
  const own = (event: Event) => event.target instanceof Node && element?.contains(event.target) === true;

  // A draft is committed as the text becomes read-only, so that what was typed is kept.
  createEffect(readOnly, (read) => {
    if (read) commit();
  });

  const backspace = (event: KeyboardEvent) => {
    if (!props.onBackspaceEmpty || !element || composing || event.isComposing || readOnly()) return;
    if (DomText.readText(element) !== "") return;
    event.preventDefault();
    if (event.repeat) return;
    commit();
    props.onBackspaceEmpty();
  };

  const scheduleCommit = () => {
    clearTimeout(timer);
    timer = setTimeout(commit, idleCommitMs);
  };

  return (
    <BubbleMenu>
      <Polymorphic
        class={cn(
          "min-h-12 leading-relaxed",
          "p-2 bg-base/60 data-[read-only]:bg-transparent rounded outline-none focus:ring-1 focus:ring-link/60",
          "whitespace-pre-wrap",
          // Laid over the empty text, so that the caret stays at its start.
          "relative data-[placeholder]:before:absolute data-[placeholder]:before:inset-x-2 data-[placeholder]:before:top-2",
          "data-[placeholder]:before:content-[attr(data-placeholder)] data-[placeholder]:before:text-dim/60",
          "data-[placeholder]:before:pointer-events-none",
        )}
        as={[BubbleMenu.Target, "div"]}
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
          else if (event.key === "Backspace") backspace(event);
        }}
        onBlur={commit}
      />
      <Show when={mayAnnotate()}>
      <BubbleMenu.Content
        // Inverted colors and a short pop-in, so that the menu is noticed when it appears over the text.
        class={cn(
          "bg-main shadow-lg shadow-black/50 rounded-lg motion-safe:animate-pop-in",
          "gap-0.5",
          "text-[var(--color-base)]",
          "data-[side=bottom]:[--pop-in-from:-4px]",
        )}
        aria-label="選択範囲の操作"
      >
        <BubbleMenu.Item class="p-2 focus-visible:bg-base/15 hover:bg-base/15 rounded-md text-lg/none"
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
            <BubbleMenu.Item class="p-2 focus-visible:bg-base/15 hover:bg-base/15 rounded-md text-lg/none"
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
