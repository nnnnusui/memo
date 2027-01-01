import { createMemo, createSignal, For, Show } from "solid-js";

import type { ReferentId, WorkspaceId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/model/Link";
import { RelationGraph, type RelationEdge } from "@/core/domain/readModel/RelationGraph";
import { isRelation, type ReferentState } from "@/core/domain/model/Referent";
import type { Target } from "@/shared/core/es/runtime/Command";
import { Annotate, type Step } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import { Relations } from "@/web/notes/Relations";
import type { ClientSession } from "@/web/sync/ClientSession";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import { ButtonMutation } from "@/web/ui/ButtonMutation";

import { Editable, EditMode, EditToggle } from "./EditScope";
import { mayWrite, useRole } from "./role";

import { useRelationFocus } from "./relation/RelationFocus";
import { RelationPicker, resolveChoice, type RelationChoice } from "./relation/RelationPicker";
import { RelationProperties } from "./relation/RelationProperties";
import { StatedRelationEdit } from "./relation/StatedRelationEdit";
import { UnmarkRelation } from "./relation/UnmarkRelation";
import { ReferentSearch } from "./ReferentSearch";
import { useRelationGraph, type RelationGraphReader } from "./relation/useRelationGraph";
import { OperationNote, useOperation, type Operation } from "./operation";
import { ShownBody } from "./document/ShownBody";
import { HistoryList, HistoryToggle } from "./history/HistoryList";
import { createHistoryScope, HistoryScopeContext, useHistoryScope } from "./history/HistoryScope";
import { useAggregate, useAggregates, useDetails, useWatch } from "./subscription";
import { UndoButtons, UndoScope } from "./undo";
import { LinkKind, ReferentKind } from "@/core/domain/model/Vocabulary";
import { IconButton } from "./IconButton";
import { Button } from "@/web/ui/Button";
import { StyleIconButton } from "@/web/ui/style/StyleIconButton";
import { Icon } from "./icon";
import { addIcon, closeIcon, removeIcon, showBesideIcon } from "./icon/names";
import { StyleLinkButton } from "@/web/ui/style/StyleLinkButton";

const Mention = (props: { session: ClientSession; link: LinkState; operation: Operation }) => {
  const chunkIds = createMemo(() => Referents.mentionTrail(props.session, props.link));
  useAggregates(() => chunkIds().map((id): Target => ({ kind: "textChunk", id })));
  const text = createMemo(() => {
    return Referents.mentionText(props.session, props.link, chunkIds());
  });
  return (
    <li>
      「{text() ?? "(表示されていない範囲)"}」
      <Editable>
        <ButtonMutation class="px-1 text-dim hover:text-accent"
          aria-label="注釈を削除"
          title="注釈を削除"
          onApply={() => props.operation.send([Annotate.unannotate(props.link.id)])}
        >
          <Icon icon={removeIcon} />
        </ButtonMutation>
      </Editable>
    </li>
  );
};

const RelationItem = (props: {
  session: ClientSession;
  operation: Operation;
  edge: RelationEdge;
  graph: RelationGraphReader;
  onOpen: (referent: ReferentId) => void;
}) => {
  const label = (id: ReferentId) => Referents.nameOfId(props.session, id) ?? "(missing)";
  const object = () => (
    <button class="text-link hover:underline"
      type="button"
      onClick={() => props.onOpen(props.edge.object)}
    >
      {label(props.edge.object)}
    </button>
  );
  return (
    <li class="flex flex-wrap items-center gap-2 data-[undefined]:text-accent"
      data-undefined={props.edge.kind === "derived" && props.edge.relation === undefined}
    >
      <button class="text-link hover:underline"
        type="button"
        onClick={() => props.onOpen(props.edge.subject)}
      >
        {label(props.edge.subject)}
      </button>
      <Show
        when={props.edge.kind === "stated" ? props.edge : undefined}
        fallback={(
          <>
            <span>-({Relations.edgeLabelOf(props.session, props.edge)})-&gt; <span class="text-xs text-dim">(導出)</span></span>
            {object()}
          </>
        )}
      >
        {(stated) => (
          <StatedRelationEdit session={props.session} edge={stated()} relations={props.graph.relations()} operation={props.operation}>
            {object()}
          </StatedRelationEdit>
        )}
      </Show>
    </li>
  );
};

/** A new relation is created first, in the same flow. */
const AddRelation = (props: {
  session: ClientSession;
  workspace: WorkspaceId;
  subject: ReferentId;
  graph: RelationGraphReader;
  operation: Operation;
}) => {
  const [relation, setRelation] = createSignal<RelationChoice>();
  const others = createMemo(() => props.graph.referents().filter((it) => it.id !== props.subject));
  const add = (object: ReferentId) => {
    const choice = relation();
    if (!choice) return;
    const resolved = resolveChoice(choice, props.workspace);
    if (!Relations.states(props.graph.links(), props.subject, resolved.relation, object)) {
      props.operation.send([...resolved.steps, Annotate.relate(props.subject, resolved.relation, object)]);
    }
    setRelation(undefined);
  };
  return (
    <div class="mt-2 flex flex-col gap-1"
      role="group"
      aria-label="関係を追加"
    >
      <span class="text-xs text-dim">関係を追加</span>
      <RelationPicker relations={props.graph.relations()} value={relation()} onChange={setRelation} label="追加する関係" />
      <Show when={relation()}>
        <ReferentSearch referents={others()} label="関係の相手を検索">
          {(object) => (
            <IconButton as={[StyleIconButton, ButtonMutation]}
              icon={addIcon}
              label="追加"
              onApply={() => add(object.id)}
            />
          )}
        </ReferentSearch>
      </Show>
    </div>
  );
};

const kindLabel = (referent: ReferentState): string => {
  if (referent.kind === ReferentKind.comment) return "コメント";
  if (referent.kind === ReferentKind.memo) return "メモ";
  if (isRelation(referent)) return "トピック・関係";
  return referent.kind === ReferentKind.topic ? "トピック" : referent.kind;
};

/**
 * Where the last of these operations stands shows beside the buttons, as the button that sent it is replaced as its
 * result is predicted.
 */
const Promote = (props: { session: ClientSession; referent: ReferentState }) => {
  // The streams up to the workspace of a comment, so that it knows where the comment goes.
  useAggregates(() => Referents.referentChain(props.session, props.referent.id));
  const workspace = createMemo(() => Referents.workspaceOf(props.session, props.referent.id));
  const operation = useOperation(props.session);
  const send = (step: Step) => operation.send([step]);
  const readOnly = useReadOnly();
  return (
    <>
      <Show when={!readOnly() && props.referent.kind === ReferentKind.comment}>
        <ButtonMutation class="text-xs"
          as={StyleLinkButton}
          disabled={workspace() === undefined}
          title="ワークスペースのトピックとして扱えるようにする"
          onApply={() => {
            const id = workspace();
            if (id) send(Annotate.promote(props.referent.id, id));
          }}
        >
          トピックにする
        </ButtonMutation>
      </Show>
      <Show when={!readOnly() && props.referent.kind === ReferentKind.topic && !isRelation(props.referent)}>
        <ButtonMutation class="text-xs"
          as={StyleLinkButton}
          title="関係のラベルとしても使えるようにする"
          onApply={() => send(Annotate.markAsRelation(props.referent.id))}
        >
          関係として使う
        </ButtonMutation>
      </Show>
      <Show when={!readOnly() && isRelation(props.referent)}>
        <UnmarkRelation session={props.session} relation={props.referent} onUnmark={send} />
      </Show>
      <OperationNote class="order-last basis-full"
        session={props.session}
        operation={operation}
      />
    </>
  );
};

/** `link` states a relation, or defines one. */
const isRelational = (link: LinkState): boolean =>
  link.kind === LinkKind.relation || link.kind === LinkKind.inverseOf || link.kind === LinkKind.subRelationOf;

export function ReferentDetail(props: {
  session: ClientSession;
  referent: ReferentId;
  onOpen: (referent: ReferentId) => void;
  onClose: () => void;
}) {
  const role = useRole(() => props.session, () => {
    const above = Referents.referentChain(props.session, props.referent).slice(1).map((target) => target.id);
    const workspace = Referents.workspaceOf(props.session, props.referent);
    return [props.referent, ...above, ...(workspace ? [workspace] : [])];
  });
  const history = createHistoryScope(() => props.referent);
  return (
    <EditMode label="参照先" writable={mayWrite(role())}>
      <HistoryScopeContext value={history}>
        <UndoScope session={props.session} body={props.referent}>
          <DetailBody {...props} />
        </UndoScope>
      </HistoryScopeContext>
    </EditMode>
  );
}

function DetailBody(props: {
  session: ClientSession;
  referent: ReferentId;
  onOpen: (referent: ReferentId) => void;
  onClose: () => void;
}) {
  useAggregate(() => ({ kind: "referent", id: props.referent }));
  const referent = createMemo(() => Referents.get(props.session, props.referent));
  const details = useDetails(() => props.referent);
  const outgoingIds = useWatch(() => ({ kind: "linksFrom", id: props.referent }));
  useAggregates(() => (outgoingIds() ?? []).map((id): Target => ({ kind: "link", id })));
  const outgoing = createMemo(() => Referents.linksOf(props.session, outgoingIds() ?? []));
  const incomingIds = useWatch(() => ({ kind: "linksTo", id: props.referent }));
  useAggregates(() => (incomingIds() ?? []).map((id): Target => ({ kind: "link", id })));
  const incoming = createMemo(() => Referents.linksOf(props.session, incomingIds() ?? []));
  const mentions = createMemo(() => incoming().filter(Referents.isMention));
  const relations = createMemo(() =>
    Referents.related(props.referent, [...outgoing(), ...incoming()]).filter((relation) => !isRelational(relation.link)));
  const workspace = createMemo((): WorkspaceId | undefined => {
    const parent = referent()?.parent;
    return parent?.kind === "workspace" ? parent.id : undefined;
  });
  const graph = useRelationGraph(workspace);
  const readOnly = useReadOnly();
  const history = useHistoryScope();
  // Changing, removing and adding the referent's relations, which shows below its list.
  const relationOperation = useOperation(props.session);
  // Removing a mention, which shows below their list.
  const mentionOperation = useOperation(props.session);
  const focus = useRelationFocus();
  const edges = createMemo(() => Relations.edgesOf(props.referent, graph.edges()));
  useAggregates(() => relations().map((relation): Target => ({ kind: "referent", id: relation.other })));
  const related = createMemo(() => {
    return relations().map((relation) => ({
      ...relation,
      label: Referents.nameOfId(props.session, relation.other) ?? "(missing)",
    }));
  });

  return (
    <article class="p-3 border border-dim/40 rounded flex flex-col gap-3"
      aria-label="参照先の詳細"
    >
      <Show when={referent()} fallback={<p class="text-sm text-dim">この参照先は見つかりません</p>}>
        {(current) => (
          <>
            <header class="flex flex-wrap items-center gap-2">
              <h3 class="font-bold">{Referents.nameOf(current())}</h3>
              <EditToggle />
              {/* Not beside the history, where the toolbar of the first block would cover them. */}
              <UndoButtons body={props.referent} />
              <span class="text-xs text-dim"
                data-testid="referent-kind"
              >{kindLabel(current())}</span>
              <Promote session={props.session} referent={current()} />
              <IconButton class="ml-auto"
                as={[StyleIconButton, Button]}
                icon={closeIcon}
                label="閉じる"
                onApply={() => props.onClose()}
              />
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
        <div class="flex items-center gap-2">
          <h4 class="font-bold text-sm text-dim">詳細</h4>
          <HistoryToggle open={history.has(props.referent)} onToggle={() => history.toggle(props.referent)} />
        </div>
        <Show when={history.bodies().length > 0}>
          <HistoryList session={props.session} root={props.referent} />
        </Show>
        <Show when={details.known() && details.document() === undefined}
          fallback={<ShownBody session={props.session} referent={props.referent} depth={1} ancestors={[]} onOpen={props.onOpen} />}
        >
          <p class="text-sm text-dim">詳細の Document がありません</p>
        </Show>
      </section>

      <section>
        <h4 class="mb-1 font-bold text-sm text-dim">言及されている箇所</h4>
        <ul class="flex flex-col gap-0.5 text-sm">
          <For each={mentions()} fallback={<li class="text-dim">なし</li>}>
            {(mention) => <Mention session={props.session} link={mention} operation={mentionOperation} />}
          </For>
        </ul>
        <OperationNote session={props.session} operation={mentionOperation} />
      </section>

      <Show when={workspace()}>
        <section>
          <div class="mb-1 flex items-center gap-2">
            <h4 class="font-bold text-sm text-dim">関係</h4>
            <IconButton as={[StyleIconButton, Button]}
              icon={showBesideIcon}
              label="横に表示"
              onApply={() => focus.focus(props.referent)}
            />
          </div>
          <ul class="flex flex-col gap-1 text-sm"
            data-testid="referent-relations"
          >
            <For each={edges()} keyed={RelationGraph.keyOf} fallback={<li class="text-dim">なし</li>}>
              {(edge) => <RelationItem session={props.session} operation={relationOperation} edge={edge()} graph={graph} onOpen={props.onOpen} />}
            </For>
          </ul>
          <OperationNote session={props.session} operation={relationOperation} />
          <Show when={readOnly() ? undefined : workspace()}>
            {(id) => <AddRelation session={props.session} workspace={id()} subject={props.referent} graph={graph} operation={relationOperation} />}
          </Show>
        </section>
      </Show>

      <Show when={referent() && isRelation(referent()!) ? workspace() : undefined}>
        {(id) => (
          <section>
            <h4 class="mb-1 font-bold text-sm text-dim">関係の性質</h4>
            <RelationProperties session={props.session} workspace={id()} relation={props.referent} graph={graph} />
          </section>
        )}
      </Show>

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
