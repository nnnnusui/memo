import { createMemo, createSignal, For, Loading, Show } from "solid-js";

import type { ReferentId, WorkspaceId } from "@/core/domain/id";
import type { RelationEdge } from "@/core/domain/readModel/RelationGraph";
import { type ReferentState } from "@/core/domain/model/Referent";
import { createRevision } from "@/web/fn/createRevision";
import { createSteady } from "@/web/fn/steady";
import { Annotate } from "@/web/notes/Annotate";
import { Referents, type TextMark } from "@/web/notes/Referents";
import { Relations } from "@/web/notes/Relations";
import { shownThrough, type ClientSession } from "@/web/sync/ClientSession";

import { describeRejection } from "./describeRejection";
import { Icon } from "@/web/ui/icon";
import { addIcon, openDetailIcon, refreshingIcon } from "@/web/ui/icon/names";
import { RejectionActions, type StatusActions } from "./RejectionActions";
import { RelationPicker, resolveChoice, type RelationChoice } from "./relation/RelationPicker";
import { StatedRelationEdit } from "./relation/StatedRelationEdit";
import { useRelationGraph, type RelationGraphReader } from "./relation/useRelationGraph";
import { OperationNote, useOperation, type Operation } from "./operation";
import { ButtonMutation } from "./ButtonMutation";
import { Editable, EditScope } from "./EditScope";
import { mayWrite, useRole } from "./role";
import { useAggregates, useDetails } from "./subscription";
import { ReferentKind } from "@/core/domain/model/Vocabulary";

/** How many relations a tooltip lists at most, besides those with the subject of its mark. */
const tipRelations = 5;

type StatedEdge = Extract<RelationEdge, { kind: "stated" }>;

/**
 * The form to state a relation from `subject` to `object`: a relation, an existing one or a new one, then a button
 * that states it, unless it is stated already. `onDone` is called once it is sent, or when the form is left.
 */
const AddPairRelation = (props: {
  session: ClientSession;
  workspace: WorkspaceId;
  subject: ReferentId;
  object: ReferentId;
  graph: RelationGraphReader;
  operation: Operation;
  onDone: () => void;
}) => {
  const [relation, setRelation] = createSignal<RelationChoice>();
  const add = () => {
    const choice = relation();
    if (!choice) return;
    const resolved = resolveChoice(choice, props.workspace);
    if (!Relations.states(props.graph.links(), props.subject, resolved.relation, props.object)) {
      props.operation.send([...resolved.steps, Annotate.relate(props.subject, resolved.relation, props.object)]);
    }
    props.onDone();
  };
  return (
    <div class="flex flex-col gap-1">
      <RelationPicker relations={props.graph.relations()} value={relation()} onChange={setRelation} label="追加する関係" />
      <div class="flex gap-1">
        <ButtonMutation class="px-2 py-0.5 hover:bg-link/10 disabled:opacity-50 border border-link/60 rounded text-xs text-link"
          disabled={relation() === undefined}
          onApply={add}
        >
          追加
        </ButtonMutation>
        <button class="px-2 py-0.5 text-xs text-dim hover:text-main"
          type="button"
          onClick={() => props.onDone()}
        >
          やめる
        </button>
      </div>
    </div>
  );
};

/**
 * The relations of `referent` in its tooltip, as they are stated: `→ 父親 源一` for one from it, `← 父親 太郎` for one
 * to it. Derived inverses are left out, as the arrow already reads the stated edge both ways. With a `subject`, the
 * referent whose details hold the mark, the relations between the two come first, as `← 父親` with neither end named,
 * as both are plain where the tooltip is opened: each with a select to change it and an icon button to remove it, and
 * the last with one to add a relation from the subject, alone when there is none. They are read, with the name of each
 * relation in place of its select, until they are edited on their own, by a user who may write on the workspace. The others follow, as many as
 * `tipRelations`, and how many more there are. It reads the relation graph of the referent's workspace while the
 * tooltip is open.
 */
const TipRelations = (props: { session: ClientSession; referent: ReferentState; subject: ReferentId | undefined }) => {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const workspace = () => (props.referent.parent.kind === "workspace" ? props.referent.parent.id : undefined);
  const graph = useRelationGraph(workspace);
  // Changing, removing and adding the relations with the subject, which shows below them.
  const operation = useOperation(props.session);
  const stated = createMemo(() =>
    Relations.edgesOf(props.referent.id, graph.edges().filter((edge): edge is StatedEdge => edge.kind === "stated")) as StatedEdge[]);
  const withSubject = (edge: StatedEdge) => props.subject !== undefined && (edge.subject === props.subject || edge.object === props.subject);
  const pair = createMemo(() => stated().filter(withSubject));
  const others = createMemo(() => stated().filter((edge) => !withSubject(edge)));
  const label = (id: ReferentId) => (revision(), Referents.nameOfId(props.session, id) ?? "(missing)");
  const [adding, setAdding] = createSignal(false);
  const role = useRole(() => props.session, () => {
    const id = workspace();
    return id ? [id] : [];
  });
  const addButton = () => (
    <Show when={workspace() && !adding()}>
      <button class="px-1 text-dim hover:text-link"
        type="button"
        aria-label="関係を追加"
        title="関係を追加"
        onClick={() => setAdding(true)}
      >
        <Icon icon={addIcon} />
      </button>
    </Show>
  );
  const arrow = (edge: StatedEdge) => {
    const outgoing = edge.subject === props.referent.id;
    return (
      <span class="text-dim"
        aria-label={outgoing ? "から" : "へ"}
      >
        {outgoing ? "→" : "←"}
      </span>
    );
  };
  return (
    <>
      <Show when={props.subject !== undefined && props.subject !== props.referent.id ? props.subject : undefined}>
        {(subject) => (
          <section class="py-1 border-y border-main/15 flex flex-col gap-1 text-xs"
            aria-label={`「${label(subject())}」との関係`}
            data-testid="referent-tip-pair"
          >
            <EditScope label="関係" writable={mayWrite(role())}>
            <ul class="flex flex-col gap-0.5">
              <For each={pair()}>
                {(edge) => (
                  <li class="flex items-center gap-1">
                    {arrow(edge)}
                    <StatedRelationEdit session={props.session} edge={edge} relations={graph.relations()} operation={operation} />
                    <Show when={pair().at(-1) === edge}><Editable>{addButton()}</Editable></Show>
                  </li>
                )}
              </For>
              <Show when={pair().length === 0}>
                <Editable><li class="flex items-center">{addButton()}</li></Editable>
              </Show>
            </ul>
            <Editable>
            <Show when={adding() ? workspace() : undefined}>
              {(id) => (
                <AddPairRelation session={props.session}
                  operation={operation}
                  workspace={id()}
                  subject={subject()}
                  object={props.referent.id}
                  graph={graph}
                  onDone={() => setAdding(false)}
                />
              )}
            </Show>
            </Editable>
            <OperationNote session={props.session} operation={operation} />
            </EditScope>
          </section>
        )}
      </Show>
      <Show when={others().length > 0}>
        <ul class="flex flex-col text-xs"
          data-testid="referent-tip-relations"
        >
          <For each={others().slice(0, tipRelations)}>
            {(edge) => (
              <li>
                {arrow(edge)}
                {" "}
                <span class="text-dim">{(revision(), Relations.edgeLabelOf(props.session, edge))}</span>
                {" "}
                {label(edge.subject === props.referent.id ? edge.object : edge.subject)}
              </li>
            )}
          </For>
          <Show when={others().length > tipRelations}>
            <li class="text-dim">ほか {others().length - tipRelations} 件</li>
          </Show>
        </ul>
      </Show>
    </>
  );
};

type ItemProps = { session: ClientSession; mark: TextMark; onOpen: (referent: ReferentId) => void };

/**
 * One referent of the tooltip. It reads the referent's details while the tooltip is open: through every layer while
 * the mark is the client's own pending or rejected link, so the label and the text it sent show with it.
 */
const Item = (props: ItemProps) => {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const through = () => (props.mark.status ? "read" : "view");
  const views = () => (through() === "read" ? shownThrough(props.session) : props.session);
  const referent = createMemo(() => {
    revision();
    return props.mark.referent ? Referents.get(views(), props.mark.referent) : undefined;
  });
  const details = useDetails(() => props.mark.referent, through);
  // The streams up to the referent whose details hold the mark, the subject of the relations it is shown with.
  const chunk = () => (props.mark.link.source.kind === "text" ? props.mark.link.source.chunk : undefined);
  useAggregates(() => {
    const id = chunk();
    return id ? (revision(), Referents.placeChain(props.session, id)) : [];
  });
  const subject = createMemo(() => {
    revision();
    const id = chunk();
    return id && !props.mark.status ? Relations.subjectOfChunk(props.session, id) : undefined;
  });
  // Pending until the details are known, so `<Loading>` shows that they are loading rather than that they are empty.
  const summary = createMemo<string>(() => {
    revision();
    if (!details.known()) return new Promise<string>(() => {});
    return Referents.summarize(Referents.textOfChunks(views(), details.chunks()));
  });

  // Shown only for a refresh long enough to notice, and then long enough to see, so it never flickers.
  const refreshing = createSteady(() => details.known() && details.cached(), { delay: 300, minimum: 600 });

  const rejection = () => (props.mark.status?.kind === "rejected" ? props.mark.status.rejection : undefined);
  const pending = () => props.mark.status?.kind === "pending";
  const actions: StatusActions = {
    resend: (id) => props.session.resend(id),
    discard: (id) => props.session.discard(id),
    describe: describeRejection,
  };

  return (
    <li class="flex flex-col gap-0.5">
      <Show when={rejection()}>
        {(rejected) => (
          <div class="flex items-center gap-2"
            data-testid="annotation-status"
          >
            <span class="text-accent">却下された注釈</span>
            <span class="text-xs text-dim">{describeRejection(rejected().error)}</span>
            <span class="ml-auto">
              <RejectionActions rejection={rejected()} actions={actions} label="却下された注釈" small />
            </span>
          </div>
        )}
      </Show>
      <Show when={pending()}>
        <span class="text-xs text-dim"
          data-testid="annotation-status"
        >送信中</span>
      </Show>
      <Show when={referent()} fallback={<span class="text-dim">(missing)</span>}>
        {(current) => (
          <>
            {/* The icon's bottom is on the label's. */}
            <div class="flex items-end gap-2">
              <span class="mt-1 font-bold">{current().kind === ReferentKind.comment ? "コメント" : current().label}</span>
              {/* Always there, so its icon is loaded before it shows; it fades in and out instead. */}
              <span class="opacity-0 data-[shown]:opacity-100 transition-opacity duration-300 text-xs text-dim"
                role="status"
                aria-label="更新中"
                aria-hidden={refreshing() ? "false" : "true"}
                data-testid="referent-refreshing"
                data-shown={refreshing()}
              >
                <Icon icon={refreshingIcon} />
              </span>
              <Show when={!rejection()}>
                <button class="h-full ml-auto mb-0.5 px-1 text-link hover:text-main"
                  type="button"
                  aria-label="詳細を開く"
                  title="詳細を開く"
                  onClick={() => props.onOpen(current().id)}
                >
                  <Icon icon={openDetailIcon} />
                </button>
              </Show>
            </div>
            {/* Read after the details, so the many streams of the graph do not hold up the summary. */}
            <Show when={current().kind !== ReferentKind.comment && details.known()}>
              <TipRelations session={props.session} referent={current()} subject={subject()} />
            </Show>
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
 * The tooltip of an annotated span: for each referent its marks link to, its label (or that it is a comment), its
 * relations, those with the referent whose details hold the span first and editable, and the summary of its details, with a button that opens its detail view. The details are read only while it is open. A
 * mark of the client's own link says that it is being sent while it is pending; once rejected, it gives the reason and
 * the buttons to send the annotation again or discard it, above the label and the text it sent. A rejected referent
 * has no detail view to open. Details the client kept from an earlier opening show at once, with an indicator that
 * they are being refreshed until the server's arrive; it fades in only when the refresh takes a while, and stays a
 * moment once shown.
 */
export function ReferentTip(props: { session: ClientSession; marks: readonly TextMark[]; onOpen: (referent: ReferentId) => void }) {
  return (
    <ul class="pb-1 flex flex-col gap-2">
      <For each={props.marks} keyed={(mark) => mark.link.id}>
        {(mark) => <Item session={props.session} mark={mark()} onOpen={props.onOpen} />}
      </For>
    </ul>
  );
}
