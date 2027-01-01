import { createMemo, Show } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { ShownBody } from "../document/ShownBody";
import { useAggregate } from "../subscription";

export function MemoEditor(props: { session: ClientSession; memo: ReferentId; onOpen: (referent: ReferentId) => void }) {
  useAggregate(() => ({ kind: "referent", id: props.memo }));
  const memo = createMemo(() => Referents.get(props.session, props.memo));

  return (
    <article aria-label="メモ">
      <Show when={memo()} fallback={<p class="text-sm text-dim">このメモは見つかりません</p>}>
        <ShownBody session={props.session} referent={props.memo} depth={0} ancestors={[]} onOpen={props.onOpen} />
      </Show>
    </article>
  );
}
