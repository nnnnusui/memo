import { render, type JSX } from "@solidjs/web";
import { createEffect, createSignal, For, getOwner, onSettled, runWithOwner, Show } from "solid-js";

import { cn } from "@/web/fn/cn";
import type { TextMark } from "@/web/notes/Referents";
import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";
import { BubbleMenu } from "@/web/ui/bubbleMenu";
import { Icon } from "@/web/ui/icon";
import { annotateIcon } from "@/web/ui/icon/names";
import { Polymorphic } from "@/web/ui/render/Polymorphic";
import { TextTip } from "@/web/ui/TextTip";

import { DomText, type TextSelectionOffsets } from "./domText";

/** How long typing must pause before the draft is committed. */
const idleCommitMs = 700;

/** Keys that move the caret, which commits the draft as the pointer does. */
const navigationKeys = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);

/** A run of characters covered by the same marks, keyed by its first character and its marks. */
type Run = { key: string; text: string; marks: TextMark[] };

const keyOf = (marks: readonly TextMark[]): string => marks.map((mark) => mark.link.id).join("\n");

/**
 * Splits `chars` into runs covered by the same marks. A mark whose ends are not both visible, or are out of order
 * after a move, is left out: how to render such spans is still open.
 */
const runsOf = (chars: readonly VisibleChar[], marks: readonly TextMark[]): Run[] => {
  const covering = chars.map(() => [] as TextMark[]);
  for (const mark of marks) {
    if (mark.start < 0 || mark.end < mark.start) continue;
    for (let index = mark.start; index <= mark.end; index++) covering[index]?.push(mark);
  }
  const runs: Run[] = [];
  chars.forEach((char, index) => {
    const own = covering[index] ?? [];
    const last = runs.at(-1);
    if (last && keyOf(last.marks) === keyOf(own)) last.text += char.text;
    else runs.push({ key: `${char.ref.piece}:${char.ref.offset}|${keyOf(own)}`, text: char.text, marks: own });
  });
  return runs;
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

type Shown = { chars: readonly VisibleChar[]; marks: readonly TextMark[] };

/**
 * The annotated runs of the shown text, with the placeholder that shows an empty last line. `onDrawn` is called once
 * they are in the DOM, which is later than rendering them.
 */
const Runs = (p: { shown: Shown; tip: (marks: readonly TextMark[]) => JSX.Element; onDrawn: () => void }) => {
  const runs = () => runsOf(p.shown.chars, p.shown.marks);
  onSettled(() => p.onDrawn());
  return (
    <>
      {/* Keyed by content rather than by object, so that an open tooltip stays open when other text changes. */}
      <For each={runs()} keyed={(run) => run.key}>
        {(run) => (
          <Show when={run().marks.length > 0} fallback={<span>{run().text}</span>}>
            <TextTip
              class="rounded-sm bg-link/20 underline decoration-link underline-offset-4"
              tip={p.tip(run().marks)}
              pinnable={false}
            >
              {run().text}
            </TextTip>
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
 * The text of a section, edited in place with its annotations shown. While the draft is clean the element shows
 * `chars`; typing makes it dirty, and the browser then edits the element freely until the draft is committed: when
 * typing pauses, when the element loses focus, when the caret is moved by the pointer or a navigation key, and never
 * during IME composition. On commit, `onEdit` gets the characters the draft started from and the new text, and the
 * element is rebuilt from the model with the selection kept where it was.
 *
 * Changes from elsewhere wait while the draft is dirty. While the element holds the selection they rebuild it with
 * the selection after the same characters; otherwise they update the runs in place, so an open tooltip stays open.
 * Hovering an annotated span shows `tip` of its marks, and selecting text shows a toolbar whose button passes the
 * first and last characters of the selection to `onAnnotate`. The browser's own undo is off, as it would replay edits
 * on rebuilt nodes.
 */
export function EditableText(props: {
  chars: readonly VisibleChar[];
  marks: readonly TextMark[];
  tip: (marks: readonly TextMark[]) => JSX.Element;
  onEdit: (base: readonly VisibleChar[], next: string) => void;
  onAnnotate: (from: VisibleChar, to: VisibleChar) => void;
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
  const [shown, setShown] = createSignal<Shown>({ chars: [], marks: [] });
  const [resync, setResync] = createSignal(0);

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
      render(() => <Runs shown={shown()} tip={props.tip} onDrawn={onDrawn} />, target));
  };

  const annotate = (chars: readonly VisibleChar[], start: number, end: number) => {
    const from = chars[start];
    const to = chars[end - 1];
    if (from && to) props.onAnnotate(from, to);
  };

  createEffect(
    () => ({ chars: props.chars, marks: props.marks, resync: resync() }),
    ({ chars, marks }) => {
      if (!element || base !== null) return;
      const next = { chars, marks };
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
    // Rebuilds the element even when this commit changed nothing, and shows what arrived meanwhile.
    setResync((n) => n + 1);
  };

  const scheduleCommit = () => {
    clearTimeout(timer);
    timer = setTimeout(commit, idleCommitMs);
  };

  return (
    <BubbleMenu>
      <Polymorphic
        as={[BubbleMenu.Target, "div"]}
        ref={(it: HTMLElement) => (element = it)}
        contenteditable="plaintext-only"
        spellcheck={false}
        class={cn(
          "min-h-12 whitespace-pre-wrap rounded bg-base/60 p-2 leading-relaxed outline-none",
          "focus:ring-1 focus:ring-link/60",
        )}
        data-testid="editable-text"
        onBeforeInput={(event: InputEvent) => {
          if (event.inputType === "historyUndo" || event.inputType === "historyRedo") event.preventDefault();
        }}
        onInput={() => {
          base ??= shown().chars;
          if (!composing) scheduleCommit();
        }}
        onCompositionStart={() => {
          composing = true;
          clearTimeout(timer);
        }}
        onCompositionEnd={() => {
          composing = false;
          scheduleCommit();
        }}
        onPointerUp={commit}
        onKeyDown={(event: KeyboardEvent) => {
          if (navigationKeys.has(event.key)) commit();
        }}
        onBlur={commit}
      />
      <BubbleMenu.Content
        // Inverted colors and a short pop-in, so that the menu is noticed when it appears over the text.
        class={cn(
          "gap-0.5 rounded-lg bg-main text-[var(--color-base)] shadow-lg shadow-black/50",
          "motion-safe:animate-pop-in data-[side=bottom]:[--pop-in-from:-4px]",
        )}
        aria-label="選択範囲の操作"
      >
        <BubbleMenu.Item
          class="rounded-md p-2 text-lg leading-none hover:bg-base/15 focus-visible:bg-base/15"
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
      </BubbleMenu.Content>
    </BubbleMenu>
  );
}
