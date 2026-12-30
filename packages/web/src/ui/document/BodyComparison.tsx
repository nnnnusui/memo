import { createEffect, createSignal } from "solid-js";

import { useReadOnly } from "@/web/fn/context/ReadOnly";

import { ComparisonContext, createComparison } from "../history/Comparison";
import type { ChosenEntry } from "../history/HistoryScope";
import { PastBar } from "../history/PastBodyView";
import { levelColumns } from "../levelColumns";
import { BodyInHistory, type BodyProps } from "./BodyView";

/** The body as of `entry` on the left and as it is on the right, what is the same in both level with each other. */
export const BodyComparison = (props: BodyProps & { entry: ChosenEntry }) => {
  const comparison = createComparison();
  const readOnly = useReadOnly();
  const [past, setPast] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  const [present, setPresent] = createSignal<HTMLElement | undefined>(undefined, { ownedWrite: true });
  createEffect(() => [past(), present()] as const, ([left, right]) => (left && right ? levelColumns(left, right) : undefined));

  return (
    <div class="grid grid-cols-2 gap-x-6 gap-y-3">
      <div><PastBar entry={props.entry} marked={comparison.marked()} onMark={comparison.setMarked} /></div>
      <p class="px-2 py-1 text-sm text-dim">現在の本文</p>
      <section class="min-w-0"
        ref={(element) => setPast(() => element)}
        aria-label="過去の本文"
      >
        <ComparisonContext value={{ ...comparison, side: "past", readOnly }}>
          <BodyInHistory {...props} />
        </ComparisonContext>
      </section>
      <section class="min-w-0"
        ref={(element) => setPresent(() => element)}
        aria-label="現在の本文"
      >
        <ComparisonContext value={{ ...comparison, side: "present", readOnly }}>
          <BodyInHistory {...props} />
        </ComparisonContext>
      </section>
    </div>
  );
};
