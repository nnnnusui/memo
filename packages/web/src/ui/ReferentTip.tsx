import { createMemo, For, Show } from "solid-js";

import type { ReferentId } from "@/domain/id";
import { commentKind } from "@/domain/referent/Referent";
import { createRevision } from "@/web/fn/createRevision";
import { Referents, type TextMark } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

/**
 * The tooltip of an annotated span: for each referent its marks link to, its label (or that it is a comment) and the
 * summary of its details, with a button that opens its detail view.
 */
export function ReferentTip(props: { session: ClientSession; marks: readonly TextMark[]; onOpen: (referent: ReferentId) => void }) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const items = createMemo(() => {
    revision();
    return props.marks.map((mark) => {
      const referent = mark.referent ? Referents.get(props.session, mark.referent) : undefined;
      const summary = referent ? Referents.summarize(Referents.detailsText(props.session, referent.id)) : "";
      return { key: mark.link.id, referent, summary };
    });
  });

  return (
    <ul class="flex flex-col gap-2 py-1">
      <For each={items()}>
        {(item) => (
          <li class="flex flex-col gap-0.5">
            <Show when={item.referent} fallback={<span class="text-dim">(missing)</span>}>
              {(referent) => (
                <>
                  <div class="flex items-center gap-2">
                    <span class="font-bold">{referent().kind === commentKind ? "コメント" : referent().label}</span>
                    <button type="button" class="ml-auto text-xs text-link hover:underline"
                      onClick={() => props.onOpen(referent().id)}
                    >
                      詳細を開く
                    </button>
                  </div>
                  <p class="whitespace-pre-wrap text-main/80" data-testid="referent-summary">
                    {item.summary === "" ? "詳細はまだありません" : item.summary}
                  </p>
                </>
              )}
            </Show>
          </li>
        )}
      </For>
    </ul>
  );
}
