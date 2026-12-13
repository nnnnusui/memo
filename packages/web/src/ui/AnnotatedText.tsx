import { createMemo, For } from "solid-js";

import type { VisibleChar } from "@/web/text/VisibleText";

/** A link from a span of the visible text, by the indices of its first and last characters. */
export type TextMark = { id: string; start: number; end: number; label: string };

type Run = { text: string; labels: string[] };

/**
 * Splits `chars` into runs covered by the same marks. A mark whose ends are not both visible, or are out of order
 * after a move, is left out: how to render such spans is still open.
 */
const runsOf = (chars: readonly VisibleChar[], marks: readonly TextMark[]): Run[] => {
  const labels = chars.map(() => [] as string[]);
  for (const mark of marks) {
    if (mark.start < 0 || mark.end < mark.start) continue;
    for (let index = mark.start; index <= mark.end; index++) labels[index]?.push(mark.label);
  }
  const runs: Run[] = [];
  chars.forEach((char, index) => {
    const own = labels[index] ?? [];
    const last = runs.at(-1);
    if (last && last.labels.join("\n") === own.join("\n")) last.text += char.text;
    else runs.push({ text: char.text, labels: own });
  });
  return runs;
};

/** The visible text with its linked spans highlighted; hovering a span names what it links to. */
export function AnnotatedText(props: { chars: readonly VisibleChar[]; marks: readonly TextMark[] }) {
  const runs = createMemo(() => runsOf(props.chars, props.marks));
  return (
    <p class="min-h-12 whitespace-pre-wrap rounded bg-base/60 p-2 leading-relaxed">
      <For each={runs()}>
        {(run) => (
          <span
            class={{ "rounded-sm bg-link/20 underline decoration-link underline-offset-4": run.labels.length > 0 }}
            title={run.labels.join(", ")}
          >
            {run.text}
          </span>
        )}
      </For>
    </p>
  );
}
