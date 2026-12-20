import { createMemo, For, Show } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import { createRevision } from "@/web/fn/createRevision";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { OperationNote, useOperation } from "../operation";
import { TextChunkView } from "../TextChunkView";
import { useAggregate, useDetails } from "../subscription";

/**
 * The memo `memo` as a page: its title, which renames the memo when it is changed, and its text, the text chunks of its
 * details, edited and annotated in place. Read-only, the title is a heading and the text is not editable.
 */
export function MemoEditor(props: { session: ClientSession; memo: ReferentId; onOpen: (referent: ReferentId) => void }) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  useAggregate(() => ({ kind: "referent", id: props.memo }));
  const memo = createMemo(() => (revision(), Referents.get(props.session, props.memo)));
  const details = useDetails(() => props.memo);
  const readOnly = useReadOnly();
  const renaming = useOperation(props.session);
  /** Renames the memo to `title`, unless it is blank or the title already. */
  const rename = (title: string) => {
    const label = title.trim();
    if (label === "" || label === memo()?.label) return;
    renaming.send([{ target: { kind: "referent", id: props.memo }, kind: "rename", payload: { label } }]);
  };

  return (
    <article class="max-w-3xl mx-auto flex flex-col gap-3"
      aria-label="メモ"
    >
      <Show when={memo()} fallback={<p class="text-sm text-dim">このメモは見つかりません</p>}>
        {(current) => (
          <Show
            when={!readOnly()}
            fallback={<h2 class="font-bold text-2xl">{Referents.nameOf(current())}</h2>}
          >
            <input class="px-1 bg-transparent border-b border-transparent focus:border-dim/40 outline-none font-bold text-2xl"
              aria-label="メモのタイトル"
              value={Referents.nameOf(current())}
              onChange={(event) => rename(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
          </Show>
        )}
      </Show>
      <OperationNote session={props.session} operation={renaming} />
      <For each={details.chunks()} fallback={<p class="text-sm text-dim">本文を読み込んでいます</p>}>
        {(chunk) => <TextChunkView session={props.session} chunk={chunk} onOpen={props.onOpen} />}
      </For>
    </article>
  );
}
