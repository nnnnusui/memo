import { createMemo, Show } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { BodyInHistory } from "../document/BodyView";
import { HistoryToggle } from "../history/BodyHistory";
import { useHistory } from "../history/HistoryColumn";
import { useAggregate } from "../subscription";

export function MemoEditor(props: { session: ClientSession; memo: ReferentId; onOpen: (referent: ReferentId) => void }) {
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  useAggregate(() => ({ kind: "referent", id: props.memo }));
  const memo = createMemo(() => (changeCount(), Referents.get(props.session, props.memo)));
  const history = useHistory(() => props.memo);

  return (
    <article class="max-w-3xl mx-auto flex flex-col gap-3"
      aria-label="メモ"
    >
      <Show when={memo()} fallback={<p class="text-sm text-dim">このメモは見つかりません</p>}>
        {/* On the right, as the toolbar of the first block shows over the left. */}
        <HistoryToggle class="self-end"
          open={history.open()}
          onToggle={history.toggle}
        />
        <BodyInHistory session={props.session} history={history} referent={props.memo} depth={0} ancestors={[]} onOpen={props.onOpen} />
      </Show>
    </article>
  );
}
