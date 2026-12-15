import { createEffect, createSignal } from "solid-js";

import { VisibleText, type VisibleChar } from "@/web/text/VisibleText";

import { Icon } from "./icon";
import { annotateIcon } from "./icon/names";

/** How long typing must pause before the draft is committed. */
const idleCommitMs = 700;

const textOf = (chars: readonly VisibleChar[]): string => chars.map((char) => char.text).join("");

/** The code point index of the UTF-16 index `index` of `text`. */
const codePointIndex = (text: string, index: number): number => Array.from(text.slice(0, index)).length;

/** The UTF-16 index of the code point index `index` of `chars`. */
const utf16Index = (chars: readonly VisibleChar[], index: number): number => textOf(chars.slice(0, index)).length;

/**
 * Where the caret at `index` of `before` belongs in `after`: right after the same character, so that edits from
 * elsewhere do not push it around.
 */
const carry = (before: readonly VisibleChar[], after: readonly VisibleChar[], index: number): number => {
  const anchor = before[index - 1];
  if (!anchor) return 0;
  const found = VisibleText.indexOf(after, anchor.ref);
  return found === -1 ? Math.min(index, after.length) : found + 1;
};

/**
 * A plain text editor over the visible text of a section. Its text is the draft: typing changes only the textarea,
 * and the draft is committed when typing pauses, when the editor loses focus, or when IME composition ends after a
 * pause. On commit, `onEdit` gets the characters the draft started from and the new text.
 *
 * While the draft is clean, the textarea follows `chars`, keeping the caret after the same character. While it is
 * dirty, changes from elsewhere wait, and are shown after the commit. `onAnnotate` gets the first and last characters
 * of the selection, both inclusive.
 */
export function SectionEditor(props: {
  chars: readonly VisibleChar[];
  onEdit: (base: readonly VisibleChar[], next: string) => void;
  onAnnotate: (from: VisibleChar, to: VisibleChar) => void;
}) {
  let textarea: HTMLTextAreaElement | undefined;
  /** The characters the textarea shows, as of the last sync. */
  let shown: readonly VisibleChar[] = [];
  /** The characters the draft started from; `null` while the draft is clean. */
  let base: readonly VisibleChar[] | null = null;
  let composing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const [resync, setResync] = createSignal(0);

  createEffect(
    () => ({ chars: props.chars, resync: resync() }),
    ({ chars }) => {
      if (!textarea || base !== null) return;
      const text = textOf(chars);
      if (textarea.value !== text) {
        const focused = document.activeElement === textarea;
        const start = carry(shown, chars, codePointIndex(textarea.value, textarea.selectionStart));
        const end = carry(shown, chars, codePointIndex(textarea.value, textarea.selectionEnd));
        textarea.value = text;
        if (focused) textarea.setSelectionRange(utf16Index(chars, start), utf16Index(chars, end));
      }
      shown = chars;
    },
  );

  const commit = () => {
    clearTimeout(timer);
    if (!textarea || base === null || composing) return;
    const from = base;
    base = null;
    props.onEdit(from, textarea.value);
    // Shows what arrived from elsewhere while the draft was dirty, even when this commit changed nothing.
    setResync((n) => n + 1);
  };

  const scheduleCommit = () => {
    clearTimeout(timer);
    timer = setTimeout(commit, idleCommitMs);
  };

  const annotate = () => {
    if (!textarea || base !== null) return;
    const start = codePointIndex(textarea.value, textarea.selectionStart);
    const end = codePointIndex(textarea.value, textarea.selectionEnd);
    const from = shown[start];
    const to = shown[end - 1];
    if (from && to && start < end) props.onAnnotate(from, to);
  };

  return (
    <div class="flex flex-col gap-2">
      <textarea
        ref={(element) => (textarea = element)}
        class="min-h-40 w-full resize-y rounded border border-dim/40 bg-base p-2 leading-relaxed outline-none focus:border-link"
        onInput={() => {
          base ??= shown;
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
        onBlur={commit}
      />
      <div class="flex justify-end">
        <button
          type="button"
          class="rounded border border-link/60 p-1 text-lg text-link hover:bg-link/10"
          aria-label="注釈を付ける"
          title="注釈を付ける"
          onClick={annotate}
        >
          <Icon icon={annotateIcon} />
        </button>
      </div>
    </div>
  );
}
