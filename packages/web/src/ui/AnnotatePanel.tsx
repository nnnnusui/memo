import { createMemo, createSignal, For, Show } from "solid-js";

import type { AliasId, ReferentId } from "@/core/domain/id";
import type { Target } from "@/shared/core/es/runtime/Command";
import { createRevision } from "@/web/fn/createRevision";
import { Annotate, type SelectedSpan, type Step } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import { Relations } from "@/web/notes/Relations";
import type { ClientSession } from "@/web/sync/ClientSession";

import { useRelationFocus } from "./relation/RelationFocus";
import { RelationPicker, resolveChoice, type RelationChoice } from "./relation/RelationPicker";
import { useAggregates, useWatch } from "./subscription";
import { cn } from "@/web/fn/cn";

const button = "rounded border border-link/60 px-2 py-0.5 text-sm text-link hover:bg-link/10";

/**
 * The choices for annotating `span`: link it to a candidate referent (adding the span as an alias when it reads
 * otherwise), register it as a new topic, or add a comment. A link to a referent may state a relation from the
 * referent whose details hold the span, an existing one or a new one; once it is sent, the side panel opens on that
 * referent. `onDone` is called once the commands are submitted, or when the panel is closed.
 */
export function AnnotatePanel(props: { session: ClientSession; span: SelectedSpan; onDone: () => void }) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const [comment, setComment] = createSignal("");
  // The streams up to the workspace are read while the panel is open, so that it knows where new referents belong.
  useAggregates(() => (revision(), Referents.placeChain(props.session, props.span.section)));
  const place = createMemo(() => (revision(), Referents.placeOf(props.session, props.span.section)));
  const referentIds = useWatch(() => {
    const current = place();
    return current ? { kind: "referentsOf", workspace: current.workspace } : undefined;
  });
  useAggregates(() => (referentIds() ?? []).map((id): Target => ({ kind: "referent", id })));
  const candidates = createMemo(() => {
    revision();
    return Referents.candidates(Referents.referentsOf(props.session, referentIds() ?? []), props.span.text);
  });

  const submit = (steps: readonly Step[]) => {
    props.session.submitFlow(steps);
    props.onDone();
  };

  const focus = useRelationFocus();
  const [relation, setRelation] = createSignal<RelationChoice>();
  const relations = createMemo(() => Relations.relationsOf(Referents.referentsOf(props.session, referentIds() ?? [])));
  const subject = createMemo(() => (revision(), Relations.subjectOfSection(props.session, props.span.section)));
  /** Sends the commands `build` gives for the chosen relation, after those that create it when it is new. */
  const submitLink = (build: (relation?: ReferentId) => Step[]) => {
    const choice = relation();
    const current = place();
    if (!choice || !current) {
      submit(build());
      return;
    }
    const resolved = resolveChoice(choice, current.workspace);
    submit([...resolved.steps, ...build(resolved.relation)]);
    const from = subject();
    if (from) focus.focus(from);
  };

  const sameText = (text: string) => text.trim().toLowerCase() === props.span.text.trim().toLowerCase();
  /** The alias the span reads as, if any. */
  const aliasOf = (aliases: Readonly<Record<AliasId, string>>): AliasId | undefined =>
    (Object.entries(aliases) as [AliasId, string][]).find(([, text]) => sameText(text))?.[0];

  return (
    <div class="p-3 bg-base border border-link/40 rounded flex flex-col gap-3"
      role="group"
      aria-label="注釈"
    >
      <header class="flex items-center gap-2">
        <h3 class="font-bold text-sm">「{props.span.text}」に注釈を付ける</h3>
        <button class="ml-auto text-sm text-dim hover:text-main"
          type="button"
          onClick={() => props.onDone()}
        >
          閉じる
        </button>
      </header>

      <section class="flex flex-col gap-1">
        <h4 class="text-xs text-dim">
          <Show when={subject()} fallback="関係 (この場所には主語となる参照先がないため、関係は示されません)">
            {(from) => <>関係 (任意): 「{Referents.get(props.session, from())?.label}」の何か</>}
          </Show>
        </h4>
        <Show when={subject()}>
          <RelationPicker relations={relations()} value={relation()} onChange={setRelation} label="関係" />
        </Show>
      </section>

      <section class="flex flex-col gap-1">
        <h4 class="text-xs text-dim">既存の参照先と関連付ける</h4>
        <ul class="flex flex-col gap-1">
          <For each={candidates()} fallback={<li class="text-sm text-dim">候補はありません</li>}>
            {(referent) => (
              <li class="flex flex-wrap items-center gap-2 text-sm">
                <span class="font-bold">{referent.label}</span>
                <Show when={Object.values(referent.aliases).length > 0}>
                  <span class="text-dim">({Object.values(referent.aliases).join(", ")})</span>
                </Show>
                <Show
                  when={!sameText(referent.label) && aliasOf(referent.aliases) === undefined}
                  fallback={(
                    <button class={button}
                      type="button"
                      onClick={() => submitLink((id) => Annotate.toExisting(props.span, referent.id, aliasOf(referent.aliases), id))}
                    >
                      関連付ける
                    </button>
                  )}
                >
                  <button class={button}
                    type="button"
                    onClick={() => submitLink((id) => Annotate.toExisting(props.span, referent.id, undefined, id))}
                  >
                    関連付ける
                  </button>
                  <button class={button}
                    type="button"
                    onClick={() => submitLink((id) => Annotate.toExisting(props.span, referent.id, { add: props.span.text }, id))}
                  >
                    別名に追加して関連付ける
                  </button>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </section>

      <section class="flex flex-col gap-1">
        <h4 class="text-xs text-dim">新しいトピックとして登録する</h4>
        <div>
          <button class={button}
            type="button"
            disabled={place() === undefined}
            onClick={() => {
              const current = place();
              if (current) submitLink((id) => Annotate.toNewTopic(props.span, current.workspace, id));
            }}
          >
            「{props.span.text}」を登録
          </button>
        </div>
      </section>

      <section class="flex flex-col gap-1">
        <h4 class="text-xs text-dim">コメントを付ける</h4>
        <textarea
          class={cn(
            "resize-y",
            "w-full min-h-16",
            "p-2 bg-panel border border-dim/40 focus:border-link rounded outline-none",
            "text-sm",
          )}
          aria-label="コメント"
          value={comment()}
          onInput={(event) => setComment(event.currentTarget.value)}
        />
        <div>
          <button class={button}
            type="button"
            disabled={comment().trim() === "" || place() === undefined}
            onClick={() => {
              const current = place();
              if (current) submit(Annotate.comment(props.span, current.document, comment()));
            }}
          >
            コメントを付ける
          </button>
        </div>
      </section>
    </div>
  );
}
