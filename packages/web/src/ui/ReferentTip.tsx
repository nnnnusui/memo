import { createMemo, For, Loading, Show } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { commentKind } from "@/core/domain/referent/Referent";
import { createRevision } from "@/web/fn/createRevision";
import { Referents, type TextMark } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { useDetails } from "./subscription";

type ItemProps = { session: ClientSession; mark: TextMark; onOpen: (referent: ReferentId) => void };

/** One referent of the tooltip. It reads the referent's details while the tooltip is open. */
const Item = (props: ItemProps) => {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const referent = createMemo(() => {
    revision();
    return props.mark.referent ? Referents.get(props.session, props.mark.referent) : undefined;
  });
  const details = useDetails(() => props.mark.referent);
  // Pending until the details are known, so `<Loading>` shows that they are loading rather than that they are empty.
  const summary = createMemo<string>(() => {
    revision();
    if (!details.known()) return new Promise<string>(() => {});
    return Referents.summarize(Referents.textOfSections(props.session, details.sections()));
  });

  return (
    <li class="flex flex-col gap-0.5">
      <Show when={referent()} fallback={<span class="text-dim">(missing)</span>}>
        {(current) => (
          <>
            <div class="flex items-center gap-2">
              <span class="font-bold">{current().kind === commentKind ? "コメント" : current().label}</span>
              <button class="ml-auto text-xs text-link hover:underline"
                type="button"
                onClick={() => props.onOpen(current().id)}
              >
                詳細を開く
              </button>
            </div>
            <p class="whitespace-pre-wrap text-main/80"
              data-testid="referent-summary"
            >
              <Loading fallback="読み込み中…">{summary() === "" ? "詳細はまだありません" : summary()}</Loading>
            </p>
          </>
        )}
      </Show>
    </li>
  );
};

/**
 * The tooltip of an annotated span: for each referent its marks link to, its label (or that it is a comment) and the
 * summary of its details, with a button that opens its detail view. The details are read only while it is open.
 */
export function ReferentTip(props: { session: ClientSession; marks: readonly TextMark[]; onOpen: (referent: ReferentId) => void }) {
  return (
    <ul class="py-1 flex flex-col gap-2">
      <For each={props.marks} keyed={(mark) => mark.link.id}>
        {(mark) => <Item session={props.session} mark={mark()} onOpen={props.onOpen} />}
      </For>
    </ul>
  );
}
