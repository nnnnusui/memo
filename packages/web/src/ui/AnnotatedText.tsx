import type { JSX } from "@solidjs/web";
import { createMemo, For, Show } from "solid-js";

import type { TextMark } from "@/web/notes/Concepts";
import type { VisibleChar } from "@/web/text/VisibleText";

import { TextTip } from "./TextTip";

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

/** The visible text with its linked spans highlighted; hovering or pressing a span shows `tip` of its marks. */
export function AnnotatedText(props: {
  chars: readonly VisibleChar[];
  marks: readonly TextMark[];
  tip: (marks: readonly TextMark[]) => JSX.Element;
}) {
  const runs = createMemo(() => runsOf(props.chars, props.marks));
  return (
    <p class="min-h-12 whitespace-pre-wrap rounded bg-base/60 p-2 leading-relaxed" data-testid="annotated-text">
      {/* Keyed by content rather than by object, so that an open tooltip stays open when other text changes. */}
      <For each={runs()} keyed={(run) => run.key}>
        {(run) => (
          <Show when={run().marks.length > 0} fallback={<span>{run().text}</span>}>
            <TextTip
              class="rounded-sm bg-link/20 underline decoration-link underline-offset-4 outline-none focus-visible:bg-link/40"
              tip={props.tip(run().marks)}
            >
              {run().text}
            </TextTip>
          </Show>
        )}
      </For>
    </p>
  );
}
