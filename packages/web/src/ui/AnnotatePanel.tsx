import { createMemo, createSignal, Show } from "solid-js";

import type { AliasId, ReferentId } from "@/core/domain/id";
import type { Target } from "@/shared/core/es/runtime/Command";
import { createChangeCount } from "@/web/fn/createChangeCount";
import { Annotate, type Relating, type SelectedSpan, type Step } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import { Relations } from "@/web/notes/Relations";
import type { ClientSession } from "@/web/sync/ClientSession";

import { ReferentSearch } from "./ReferentSearch";
import { useRelationFocus } from "./relation/RelationFocus";
import { RelationPicker, resolveChoice, type RelationChoice } from "./relation/RelationPicker";
import { useAggregates, useWatch } from "./subscription";
import { cn } from "@/web/fn/cn";
import { ButtonMutation } from "@/web/ui/ButtonMutation";
import { IconButton } from "./IconButton";
import { Button } from "@/web/ui/Button";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";
import { closeIcon } from "./icon/names";
import { StyleLinkButton } from "@/web/ui/style/StyleLinkButton";


/** `onDone` is called once the commands are submitted, or when the panel is closed. */
export function AnnotatePanel(props: { session: ClientSession; span: SelectedSpan; onDone: () => void }) {
  const changeCount = createChangeCount((listener) => props.session.subscribe(listener));
  const [comment, setComment] = createSignal("");
  // The streams up to the workspace are read while the panel is open, so that it knows where new referents belong.
  useAggregates(() => (changeCount(), Referents.placeChain(props.session, props.span.chunk)));
  const place = createMemo(() => (changeCount(), Referents.placeOf(props.session, props.span.chunk)));
  const referentIds = useWatch(() => {
    const current = place();
    return current ? { kind: "referentsOf", workspace: current.workspace } : undefined;
  });
  useAggregates(() => (referentIds() ?? []).map((id): Target => ({ kind: "referent", id })));
  const referents = createMemo(() => (changeCount(), Referents.referentsOf(props.session, referentIds() ?? [])));

  const submit = (steps: readonly Step[]) => {
    props.session.submitFlow(steps);
    props.onDone();
  };

  const focus = useRelationFocus();
  const [relation, setRelation] = createSignal<RelationChoice>();
  const relations = createMemo(() => Relations.relationsOf(referents()));
  const subject = createMemo(() => (changeCount(), Relations.subjectOfChunk(props.session, props.span.chunk)));
  // The relations already stated from the subject, so that one is not stated twice.
  const statedIds = useWatch(() => {
    const from = subject();
    return from ? { kind: "linksFrom", id: from } : undefined;
  });
  useAggregates(() => (statedIds() ?? []).map((id): Target => ({ kind: "link", id })));
  const stated = createMemo(() => (changeCount(), Referents.linksOf(props.session, statedIds() ?? [])));
  /**
   * `target` is the referent that the span is linked to, when it exists already: the relation is left out when the
   * subject already states it to that referent.
   */
  const submitLink = (build: (relating?: Relating) => Step[], target?: ReferentId) => {
    const choice = relation();
    const current = place();
    const from = subject();
    if (!choice || !current || !from) {
      submit(build());
      return;
    }
    const resolved = resolveChoice(choice, current.workspace);
    const again = target !== undefined && Relations.states(stated(), from, resolved.relation, target);
    submit(again ? build() : [...resolved.steps, ...build({ subject: from, relation: resolved.relation })]);
    focus.focus(from);
  };

  const sameText = (text: string) => text.trim().toLowerCase() === props.span.text.trim().toLowerCase();
  const aliasOf = (aliases: Readonly<Record<AliasId, string>>): AliasId | undefined =>
    (Object.entries(aliases) as [AliasId, string][]).find(([, text]) => sameText(text))?.[0];

  return (
    <div class="p-3 bg-base border border-link/40 rounded flex flex-col gap-3"
      role="group"
      aria-label="注釈"
    >
      <header class="flex items-center gap-2">
        <h3 class="font-bold text-sm">「{props.span.text}」に注釈を付ける</h3>
        <IconButton class="ml-auto"
          as={[StyleIconButton, Button]}
          icon={closeIcon}
          label="閉じる"
          onApply={() => props.onDone()}
        />
      </header>

      <section class="flex flex-col gap-1">
        <h4 class="text-xs text-dim">
          <Show when={subject()} fallback="関係 (メモやコメントの本文からは、関係は示されません)">
            {(from) => <>関係 (任意): 「{Referents.get(props.session, from())?.label}」の何か</>}
          </Show>
        </h4>
        <Show when={subject()}>
          <RelationPicker relations={relations()} value={relation()} onChange={setRelation} label="関係" />
        </Show>
      </section>

      <section class="flex flex-col gap-1">
        <h4 class="text-xs text-dim">既存の参照先と関連付ける</h4>
        <ReferentSearch referents={referents()} initial={props.span.text} label="参照先を検索">
          {(referent) => (
            <Show
              when={!sameText(referent.label ?? "") && aliasOf(referent.aliases) === undefined}
              fallback={(
                <ButtonMutation as={StyleLinkButton}
                  onApply={() => submitLink(
                    (relating) => Annotate.toExisting(props.span, referent.id, aliasOf(referent.aliases), relating),
                    referent.id,
                  )}
                >
                  関連付ける
                </ButtonMutation>
              )}
            >
              <ButtonMutation as={StyleLinkButton}
                onApply={() => submitLink((relating) => Annotate.toExisting(props.span, referent.id, undefined, relating), referent.id)}
              >
                関連付ける
              </ButtonMutation>
              <ButtonMutation as={StyleLinkButton}
                onApply={() => submitLink(
                  (relating) => Annotate.toExisting(props.span, referent.id, { add: props.span.text }, relating),
                  referent.id,
                )}
              >
                別名に追加して関連付ける
              </ButtonMutation>
            </Show>
          )}
        </ReferentSearch>
      </section>

      <section class="flex flex-col gap-1">
        <h4 class="text-xs text-dim">新しいトピックとして登録する</h4>
        <div>
          <ButtonMutation as={StyleLinkButton}
            disabled={place() === undefined}
            onApply={() => {
              const current = place();
              if (current) submitLink((relating) => Annotate.toNewTopic(props.span, current.workspace, relating));
            }}
          >
            「{props.span.text}」を登録
          </ButtonMutation>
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
          <ButtonMutation as={StyleLinkButton}
            disabled={comment().trim() === "" || place() === undefined}
            onApply={() => {
              const current = place();
              if (current) submit(Annotate.comment(props.span, current.document, comment()));
            }}
          >
            コメントを付ける
          </ButtonMutation>
        </div>
      </section>
    </div>
  );
}
