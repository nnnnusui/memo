import type { JSX } from "@solidjs/web";
import { createMemo, For, Show } from "solid-js";

import { cn } from "@/web/fn/cn";
import type { TextMark } from "@/web/notes/Concepts";
import type { VisibleChar } from "@/web/text/VisibleText";

import { BubbleMenu } from "./bubbleMenu";
import { Icon } from "./icon";
import { annotateIcon } from "./icon/names";
import { Polymorphic } from "./render/Polymorphic";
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

/**
 * The visible text with its linked spans highlighted; hovering or pressing a span shows `tip` of its marks. Selecting
 * text shows a toolbar at the end of the selection, whose button passes its first and last characters to `onAnnotate`.
 */
export function AnnotatedText(props: {
  chars: readonly VisibleChar[];
  marks: readonly TextMark[];
  tip: (marks: readonly TextMark[]) => JSX.Element;
  onAnnotate: (from: VisibleChar, to: VisibleChar) => void;
}) {
  const runs = createMemo(() => runsOf(props.chars, props.marks));
  return (
    <BubbleMenu>
      <Polymorphic
        as={[BubbleMenu.Target, "p"]}
        class="min-h-12 whitespace-pre-wrap rounded bg-base/60 p-2 leading-relaxed"
        data-testid="annotated-text"
      >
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
      </Polymorphic>
      <BubbleMenu.Content
        // Inverted colors and a short pop-in, so that the menu is noticed when it appears over the text.
        class={cn(
          "gap-0.5 rounded-lg bg-main p-0.5 text-[var(--color-base)] shadow-lg shadow-black/50",
          "motion-safe:animate-pop-in data-[side=bottom]:[--pop-in-from:-4px]",
        )}
        aria-label="選択範囲の操作"
      >
        <BubbleMenu.Item
          class="rounded-md p-1.5 text-lg leading-none hover:bg-base/15 focus-visible:bg-base/15"
          aria-label="注釈を付ける"
          title="注釈を付ける"
          onApply={(selection) => {
            const from = props.chars[selection.start];
            const to = props.chars[selection.end - 1];
            if (from && to) props.onAnnotate(from, to);
          }}
        >
          <Icon icon={annotateIcon} />
        </BubbleMenu.Item>
      </BubbleMenu.Content>
    </BubbleMenu>
  );
}
