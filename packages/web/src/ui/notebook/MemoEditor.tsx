import { createMemo, createSignal, Show } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { createRevision } from "@/web/fn/createRevision";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { BodyView } from "../document/BodyView";
import { BodyHistory, HistoryToggle } from "../history/BodyHistory";
import { useAggregate } from "../subscription";

export function MemoEditor(props: { session: ClientSession; memo: ReferentId; onOpen: (referent: ReferentId) => void }) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  useAggregate(() => ({ kind: "referent", id: props.memo }));
  const memo = createMemo(() => (revision(), Referents.get(props.session, props.memo)));
  const [history, setHistory] = createSignal(false);

  return (
    <article class="max-w-3xl mx-auto flex flex-col gap-3"
      aria-label="メモ"
    >
      <Show when={memo()} fallback={<p class="text-sm text-dim">このメモは見つかりません</p>}>
        <HistoryToggle class="self-end"
          open={history()}
          onToggle={() => setHistory((open) => !open)}
        />
        <Show when={history()}>
          <BodyHistory session={props.session} referent={props.memo} />
        </Show>
        <BodyView session={props.session} referent={props.memo} depth={0} ancestors={[]} onOpen={props.onOpen} />
      </Show>
    </article>
  );
}
