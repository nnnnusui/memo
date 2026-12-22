import { createMemo, createSignal, For, Show } from "solid-js";

import type { ReferentId, TextChunkId, WorkspaceId } from "@/core/domain/id";
import type { LinkState } from "@/core/domain/model/Link";
import type { RelationEdge } from "@/core/domain/readModel/RelationGraph";
import { isRelation, type ReferentState } from "@/core/domain/model/Referent";
import type { Target } from "@/shared/core/es/runtime/Command";
import { createRevision } from "@/web/fn/createRevision";
import { Annotate, type Step } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import { Relations } from "@/web/notes/Relations";
import type { ClientSession } from "@/web/sync/ClientSession";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import { ButtonMutation } from "@/web/ui/ButtonMutation";

import { EditMode, EditToggle } from "./EditScope";
import { mayWrite, useRole } from "./role";

import { useRelationFocus } from "./relation/RelationFocus";
import { RelationPicker, resolveChoice, type RelationChoice } from "./relation/RelationPicker";
import { RelationProperties } from "./relation/RelationProperties";
import { StatedRelationEdit } from "./relation/StatedRelationEdit";
import { UnmarkRelation } from "./relation/UnmarkRelation";
import { ReferentSearch } from "./ReferentSearch";
import { useRelationGraph, type RelationGraphReader } from "./relation/useRelationGraph";
import { OperationNote, useOperation, type Operation } from "./operation";
import { BodyView } from "./document/BodyView";
import { useAggregate, useAggregates, useDetails, useWatch } from "./subscription";
import { LinkKind, ReferentKind } from "@/core/domain/model/Vocabulary";

/** One mention, read in the text chunks that place the piece its span starts in. */
const Mention = (props: { session: ClientSession; link: LinkState }) => {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const chunkIds = useWatch(() =>
    (props.link.source.kind === "text" ? { kind: "chunksOfPiece", piece: props.link.source.start.piece } : undefined));
  useAggregates(() => (chunkIds() ?? []).map((id): Target => ({ kind: "textChunk", id })));
  const text = createMemo(() => {
    revision();
    return Referents.mentionText(props.session, props.link, (chunkIds() ?? []) as readonly TextChunkId[]);
  });
  return <li>「{text() ?? "(表示されていない範囲)"}」</li>;
};

/**
 * One relation of the referent, stated or derived. A stated relation can be changed or removed here; a derived one
 * changes with the relation it is derived from.
 */
const RelationItem = (props: {
  session: ClientSession;
  operation: Operation;
  edge: RelationEdge;
  graph: RelationGraphReader;
  onOpen: (referent: ReferentId) => void;
}) => {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const label = (id: ReferentId) => (revision(), Referents.nameOfId(props.session, id) ?? "(missing)");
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
            <span>-({(revision(), Relations.edgeLabelOf(props.session, props.edge))})-&gt; <span class="text-xs text-dim">(導出)</span></span>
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

/**
 * The form to state a relation from `subject` to another referent: the relation, an existing one or a new one, and
 * the referent, found by search. A new relation is created first, in the same flow.
 */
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
            <ButtonMutation class="px-2 py-0.5 hover:bg-link/10 border border-link/60 rounded text-sm text-link"
              onApply={() => add(object.id)}
            >
              追加
            </ButtonMutation>
          )}
        </ReferentSearch>
      </Show>
    </div>
  );
};

/** What `referent` is, as its detail view names it. */
const kindLabel = (referent: ReferentState): string => {
  if (referent.kind === ReferentKind.comment) return "コメント";
  if (referent.kind === ReferentKind.memo) return "メモ";
  if (isRelation(referent)) return "トピック・関係";
  return referent.kind === ReferentKind.topic ? "トピック" : referent.kind;
};

/**
 * The buttons that change what `referent` is, when it can: promote a comment to a topic of the workspace of the
 * document it comments on, and mark a topic as a relation, or take the mark off again. Where the last of these
 * operations stands shows beside them, as the button that sent it is replaced as its result is predicted. They are
 * not drawn while `useReadOnly()` is.
 */
const Promote = (props: { session: ClientSession; referent: ReferentState }) => {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  // The streams up to the workspace of a comment, so that it knows where the comment goes.
  useAggregates(() => (revision(), Referents.referentChain(props.session, props.referent.id)));
  const workspace = createMemo(() => (revision(), Referents.workspaceOf(props.session, props.referent.id)));
  const operation = useOperation(props.session);
  const send = (step: Step) => operation.send([step]);
  const readOnly = useReadOnly();
  const button = "px-2 py-0.5 border border-link/60 rounded text-xs text-link hover:bg-link/10 disabled:opacity-50";
  return (
    <>
      <Show when={!readOnly() && props.referent.kind === ReferentKind.comment}>
        <ButtonMutation class={button}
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
        <ButtonMutation class={button}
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

/** Whether `link` is shown among the relations rather than the other links: it states a relation, or defines one. */
const isRelational = (link: LinkState): boolean =>
  link.kind === LinkKind.relation || link.kind === LinkKind.inverseOf || link.kind === LinkKind.subRelationOf;

/**
 * The detail view of `referent`, read until the icon button beside its label starts editing it, whatever the mode of
 * the pane, by a user who may write on the scopes it is in: its workspace, and the document of a comment.
 */
export function ReferentDetail(props: {
  session: ClientSession;
  referent: ReferentId;
  onOpen: (referent: ReferentId) => void;
  onClose: () => void;
}) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const scopes = createMemo((): string[] => {
    revision();
    const workspace = Referents.workspaceOf(props.session, props.referent);
    const parents = Referents.referentChain(props.session, props.referent).slice(1).map((target) => target.id).reverse();
    return workspace ? [workspace, ...parents] : parents;
  });
  useAggregates(() => scopes().map((id): Target => ({ kind: "access", id })));
  const role = useRole(() => props.session, scopes);
  return (
    <EditMode label="参照先" writable={mayWrite(role())}>
      <DetailBody {...props} />
    </EditMode>
  );
}

/**
 * The detail view of a referent: its label, kind and aliases, its details as editable text chunks, the spans that mention
 * it, its relations, stated and derived, the properties of a relation, and the other referents it is linked with. It
 * reads all of these while it is open. Its means of editing are not drawn while it is read-only.
 */
function DetailBody(props: {
  session: ClientSession;
  referent: ReferentId;
  onOpen: (referent: ReferentId) => void;
  onClose: () => void;
}) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  useAggregate(() => ({ kind: "referent", id: props.referent }));
  const referent = createMemo(() => (revision(), Referents.get(props.session, props.referent)));
  const details = useDetails(() => props.referent);
  const outgoingIds = useWatch(() => ({ kind: "linksFrom", id: props.referent }));
  useAggregates(() => (outgoingIds() ?? []).map((id): Target => ({ kind: "link", id })));
  const outgoing = createMemo(() => (revision(), Referents.linksOf(props.session, outgoingIds() ?? [])));
  const incomingIds = useWatch(() => ({ kind: "linksTo", id: props.referent }));
  useAggregates(() => (incomingIds() ?? []).map((id): Target => ({ kind: "link", id })));
  const incoming = createMemo(() => (revision(), Referents.linksOf(props.session, incomingIds() ?? [])));
  const mentions = createMemo(() => incoming().filter(Referents.isMention));
  const relations = createMemo(() =>
    Referents.related(props.referent, [...outgoing(), ...incoming()]).filter((relation) => !isRelational(relation.link)));
  const workspace = createMemo((): WorkspaceId | undefined => {
    const parent = referent()?.parent;
    return parent?.kind === "workspace" ? parent.id : undefined;
  });
  const graph = useRelationGraph(workspace);
  const readOnly = useReadOnly();
  // Changing, removing and adding the referent's relations, which shows below its list.
  const relationOperation = useOperation(props.session);
  const focus = useRelationFocus();
  const edges = createMemo(() => Relations.edgesOf(props.referent, graph.edges()));
  useAggregates(() => relations().map((relation): Target => ({ kind: "referent", id: relation.other })));
  const related = createMemo(() => {
    revision();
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
            <header class="flex flex-wrap items-baseline gap-2">
              <h3 class="font-bold">{Referents.nameOf(current())}</h3>
              <EditToggle class="self-center" />
              <span class="text-xs text-dim"
                data-testid="referent-kind"
              >{kindLabel(current())}</span>
              <Promote session={props.session} referent={current()} />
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
        <Show when={details.known() && details.document() === undefined}
          fallback={<BodyView session={props.session} referent={props.referent} depth={1} ancestors={[]} onOpen={props.onOpen} />}
        >
          <p class="text-sm text-dim">詳細の Document がありません</p>
        </Show>
      </section>

      <section>
        <h4 class="mb-1 font-bold text-sm text-dim">言及されている箇所</h4>
        <ul class="flex flex-col gap-0.5 text-sm">
          <For each={mentions()} fallback={<li class="text-dim">なし</li>}>
            {(mention) => <Mention session={props.session} link={mention} />}
          </For>
        </ul>
      </section>

      <Show when={workspace()}>
        <section>
          <div class="mb-1 flex items-center gap-2">
            <h4 class="font-bold text-sm text-dim">関係</h4>
            <button class="px-2 py-0.5 border border-dim/40 rounded text-xs text-dim hover:text-main"
              type="button"
              onClick={() => focus.focus(props.referent)}
            >
              横に表示
            </button>
          </div>
          <ul class="flex flex-col gap-1 text-sm"
            data-testid="referent-relations"
          >
            <For each={edges()} fallback={<li class="text-dim">なし</li>}>
              {(edge) => <RelationItem session={props.session} operation={relationOperation} edge={edge} graph={graph} onOpen={props.onOpen} />}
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
