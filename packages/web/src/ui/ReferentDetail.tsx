import { createMemo, For, Show } from "solid-js";

import type { ReferentId, SectionId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/link/Link";
import { commentKind } from "@/core/domain/referent/Referent";
import type { Target } from "@/shared/core/es/runtime/Command";
import { createRevision } from "@/web/fn/createRevision";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { SectionView } from "./SectionView";
import { useAggregate, useAggregates, useDetails, useWatch } from "./subscription";

/** One mention, read in the sections that place the piece its span starts in. */
const Mention = (props: { session: ClientSession; link: LinkState }) => {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const sectionIds = useWatch(() =>
    (props.link.source.kind === "text" ? { kind: "sectionsOfPiece", piece: props.link.source.start.piece } : undefined));
  useAggregates(() => (sectionIds() ?? []).map((id): Target => ({ kind: "section", id })));
  const text = createMemo(() => {
    revision();
    return Referents.mentionText(props.session, props.link, (sectionIds() ?? []) as readonly SectionId[]);
  });
  return <li>「{text() ?? "(表示されていない範囲)"}」</li>;
};

/**
 * The detail view of a referent: its label, kind and aliases, its details as editable sections, the spans that mention
 * it, and the referents it is linked with. It reads all of these while it is open.
 */
export function ReferentDetail(props: {
  session: ClientSession;
  referent: ReferentId;
  onOpen: (referent: ReferentId) => void;
  onClose: () => void;
}) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  useAggregate(() => ({ kind: "referent", id: props.referent }));
  const referent = createMemo(() => (revision(), Referents.get(props.session, props.referent)));
  const details = useDetails(() => props.referent);
  const incomingIds = useWatch(() => ({ kind: "linksTo", id: props.referent }));
  useAggregates(() => (incomingIds() ?? []).map((id): Target => ({ kind: "link", id })));
  const incoming = createMemo(() => (revision(), Referents.linksOf(props.session, incomingIds() ?? [])));
  const mentions = createMemo(() => incoming().filter(Referents.isMention));
  const relations = createMemo(() => Referents.related(props.referent, [...details.links(), ...incoming()]));
  useAggregates(() => relations().map((relation): Target => ({ kind: "referent", id: relation.other })));
  const related = createMemo(() => {
    revision();
    return relations().map((relation) => ({
      ...relation,
      label: Referents.get(props.session, relation.other)?.label ?? "(missing)",
    }));
  });

  return (
    <article class="p-3 border border-dim/40 rounded flex flex-col gap-3"
      aria-label="参照先の詳細"
    >
      <Show when={referent()} fallback={<p class="text-sm text-dim">この参照先は見つかりません</p>}>
        {(current) => (
          <>
            <header class="flex items-baseline gap-2">
              <h3 class="font-bold">{current().label}</h3>
              <span class="text-xs text-dim">{current().kind === commentKind ? "コメント" : current().kind}</span>
              <button class="ml-auto text-sm text-dim hover:text-main"
                type="button"
                onClick={() => props.onClose()}
              >
                閉じる
              </button>
            </header>

            <Show when={Object.values(current().aliases).length > 0}>
              <p class="text-sm"
                data-testid="referent-aliases"
              >
                <span class="text-dim">別名: </span>
                {Object.values(current().aliases).join(", ")}
              </p>
            </Show>
          </>
        )}
      </Show>

      <section class="flex flex-col gap-2">
        <h4 class="font-bold text-sm text-dim">詳細</h4>
        <For each={details.sections()} fallback={<p class="text-sm text-dim">詳細の Document がありません</p>}>
          {(section) => <SectionView session={props.session} section={section} onOpen={props.onOpen} />}
        </For>
      </section>

      <section>
        <h4 class="mb-1 font-bold text-sm text-dim">言及されている箇所</h4>
        <ul class="flex flex-col gap-0.5 text-sm">
          <For each={mentions()} fallback={<li class="text-dim">なし</li>}>
            {(mention) => <Mention session={props.session} link={mention} />}
          </For>
        </ul>
      </section>

      <Show when={related().length > 0}>
        <section>
          <h4 class="mb-1 font-bold text-sm text-dim">関連する参照先</h4>
          <ul class="flex flex-wrap gap-2 text-sm">
            <For each={related()}>
              {(relation) => (
                <li>
                  <button class="px-2 py-0.5 bg-link/15 rounded text-link"
                    type="button"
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
