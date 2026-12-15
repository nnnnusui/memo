import { createMemo, For, Show } from "solid-js";

import type { ReferentId } from "@/domain/id";
import { commentKind } from "@/domain/referent/Referent";
import { createRevision } from "@/web/fn/createRevision";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { SectionView } from "./SectionView";

/**
 * The detail view of a referent: its label, kind and aliases, its details as editable sections, the spans that mention
 * it, and the referents it is linked with.
 */
export function ReferentDetail(props: {
  session: ClientSession;
  referent: ReferentId;
  onOpen: (referent: ReferentId) => void;
  onClose: () => void;
}) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const referent = createMemo(() => (revision(), Referents.get(props.session, props.referent)));
  const sections = createMemo(() => (revision(), Referents.details(props.session, props.referent)?.sections ?? []));
  const mentions = createMemo(() => (revision(), Referents.mentions(props.session, props.referent)));
  const related = createMemo(() => {
    revision();
    return Referents.related(props.session, props.referent).map((relation) => ({
      ...relation,
      label: Referents.get(props.session, relation.other)?.label ?? "(missing)",
    }));
  });

  return (
    <article class="flex flex-col gap-3 rounded border border-dim/40 p-3" aria-label="参照先の詳細">
      <Show when={referent()} fallback={<p class="text-sm text-dim">この参照先は見つかりません</p>}>
        {(current) => (
          <>
            <header class="flex items-baseline gap-2">
              <h3 class="font-bold">{current().label}</h3>
              <span class="text-xs text-dim">{current().kind === commentKind ? "コメント" : current().kind}</span>
              <button type="button" class="ml-auto text-sm text-dim hover:text-main" onClick={() => props.onClose()}>
                閉じる
              </button>
            </header>

            <Show when={Object.values(current().aliases).length > 0}>
              <p class="text-sm" data-testid="referent-aliases">
                <span class="text-dim">別名: </span>
                {Object.values(current().aliases).join(", ")}
              </p>
            </Show>
          </>
        )}
      </Show>

      <section class="flex flex-col gap-2">
        <h4 class="text-sm font-bold text-dim">詳細</h4>
        <For each={sections()} fallback={<p class="text-sm text-dim">詳細の Document がありません</p>}>
          {(section) => <SectionView session={props.session} section={section} onOpen={props.onOpen} />}
        </For>
      </section>

      <section>
        <h4 class="mb-1 text-sm font-bold text-dim">言及されている箇所</h4>
        <ul class="flex flex-col gap-0.5 text-sm">
          <For each={mentions()} fallback={<li class="text-dim">なし</li>}>
            {(mention) => <li>「{mention.text ?? "(表示されていない範囲)"}」</li>}
          </For>
        </ul>
      </section>

      <Show when={related().length > 0}>
        <section>
          <h4 class="mb-1 text-sm font-bold text-dim">関連する参照先</h4>
          <ul class="flex flex-wrap gap-2 text-sm">
            <For each={related()}>
              {(relation) => (
                <li>
                  <button type="button" class="rounded bg-link/15 px-2 py-0.5 text-link"
                    onClick={() => props.onOpen(relation.other)}
                  >
                    {relation.outgoing ? "→" : "←"} {relation.link.kind}: {relation.label}
                  </button>
                </li>
              )}
            </For>
          </ul>
        </section>
      </Show>
    </article>
  );
}
