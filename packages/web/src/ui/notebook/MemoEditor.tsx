import { createMemo, Show } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { BodyComparison } from "../document/BodyComparison";
import { BodyInHistory } from "../document/BodyView";
import { useHistoryScope } from "../history/HistoryScope";
import { useAggregate } from "../subscription";

export function MemoEditor(props: { session: ClientSession; memo: ReferentId; onOpen: (referent: ReferentId) => void }) {
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  useAggregate(() => ({ kind: "referent", id: props.memo }));
  const memo = createMemo(() => (changeCount(), Referents.get(props.session, props.memo)));

  const history = useHistoryScope();
  const compared = () => (history.comparing() ? history.chosen() : undefined);

  return (
    <article class="w-full max-w-3xl data-[comparing]:max-w-none mx-auto flex flex-col gap-3"
      data-comparing={compared() ? "" : undefined}
      aria-label="メモ"
    >
      <Show when={memo()} fallback={<p class="text-sm text-dim">このメモは見つかりません</p>}>
        <Show when={compared()} fallback={<BodyInHistory session={props.session} referent={props.memo} depth={0} ancestors={[]} onOpen={props.onOpen} />}>
          {(entry) => <BodyComparison session={props.session} referent={props.memo} depth={0} ancestors={[]} onOpen={props.onOpen} entry={entry()} />}
        </Show>
      </Show>
    </article>
  );
}
