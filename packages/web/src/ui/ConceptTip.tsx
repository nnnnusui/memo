import { createMemo, For, Show } from "solid-js";

import type { EntityId } from "@/domain/id";
import { createRevision } from "@/web/fn/createRevision";
import { memoKind } from "@/web/notes/Annotate";
import { Concepts, type TextMark } from "@/web/notes/Concepts";
import type { Workspace } from "@/web/sync/Workspace";

/**
 * The tooltip of an annotated span: for each entity its marks link to, its label (or that it is a memo) and the
 * summary of its details, with a button that opens its detail view.
 */
export function ConceptTip(props: { workspace: Workspace; marks: readonly TextMark[]; onOpen: (entity: EntityId) => void }) {
  const revision = createRevision((listener) => props.workspace.subscribe(listener));
  const items = createMemo(() => {
    revision();
    return props.marks.map((mark) => {
      const entity = mark.entity ? Concepts.entity(props.workspace, mark.entity) : undefined;
      const summary = entity ? Concepts.summarize(Concepts.detailsText(props.workspace, entity.id)) : "";
      return { key: mark.link.id, entity, summary };
    });
  });

  return (
    <ul class="flex flex-col gap-2 py-1">
      <For each={items()}>
        {(item) => (
          <li class="flex flex-col gap-0.5">
            <Show when={item.entity} fallback={<span class="text-dim">(missing)</span>}>
              {(entity) => (
                <>
                  <div class="flex items-center gap-2">
                    <span class="font-bold">{entity().kind === memoKind ? "メモ" : entity().label}</span>
                    <button type="button" class="ml-auto text-xs text-link hover:underline"
                      onClick={() => props.onOpen(entity().id)}
                    >
                      詳細を開く
                    </button>
                  </div>
                  <p class="whitespace-pre-wrap text-main/80" data-testid="concept-summary">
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
