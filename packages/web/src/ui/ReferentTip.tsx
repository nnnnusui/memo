import { createMemo, For, Loading, Show } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { commentKind, type ReferentState } from "@/core/domain/referent/Referent";
import { createRevision } from "@/web/fn/createRevision";
import { createSteady } from "@/web/fn/steady";
import { Referents, type TextMark } from "@/web/notes/Referents";
import { Relations } from "@/web/notes/Relations";
import { shownThrough, type ClientSession } from "@/web/sync/ClientSession";

import { describeRejection } from "./describeRejection";
import { Icon } from "@/web/ui/icon";
import { refreshingIcon } from "@/web/ui/icon/names";
import { RejectionActions, type StatusActions } from "./RejectionActions";
import { useRelationGraph } from "./relation/useRelationGraph";
import { useDetails } from "./subscription";

/** How many relations a tooltip lists at most. */
const tipRelations = 5;

/**
 * The relations of `referent` in its tooltip, as they are stated: `→ 父親 源一` for one from it, `← 父親 太郎` for one
 * to it, as many as `tipRelations`, and how many more there are. Derived inverses are left out, as the arrow already
 * reads the stated edge both ways. It reads the relation graph of the referent's workspace while the tooltip is open.
 */
const TipRelations = (props: { session: ClientSession; referent: ReferentState }) => {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const graph = useRelationGraph(() => (props.referent.parent.kind === "workspace" ? props.referent.parent.id : undefined));
  const edges = createMemo(() => Relations.edgesOf(props.referent.id, graph.edges().filter((edge) => edge.kind === "stated")));
  const label = (id: ReferentId) => (revision(), Referents.get(props.session, id)?.label ?? "(missing)");
  return (
    <Show when={edges().length > 0}>
      <ul class="flex flex-col text-xs"
        data-testid="referent-tip-relations"
      >
        <For each={edges().slice(0, tipRelations)}>
          {(edge) => {
            const outgoing = edge.subject === props.referent.id;
            return (
              <li>
                <span class="text-dim"
                  aria-label={outgoing ? "から" : "へ"}
                >
                  {outgoing ? "→" : "←"}
                </span>
                {" "}
                <span class="text-dim">{(revision(), Relations.edgeLabelOf(props.session, edge))}</span>
                {" "}
                {label(outgoing ? edge.object : edge.subject)}
              </li>
            );
          }}
        </For>
        <Show when={edges().length > tipRelations}>
          <li class="text-dim">ほか {edges().length - tipRelations} 件</li>
        </Show>
      </ul>
    </Show>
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
  // Pending until the details are known, so `<Loading>` shows that they are loading rather than that they are empty.
  const summary = createMemo<string>(() => {
    revision();
    if (!details.known()) return new Promise<string>(() => {});
    return Referents.summarize(Referents.textOfSections(views(), details.sections()));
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
            <span class="ml-auto border border-main/30 rounded-lg overflow-hidden">
              <RejectionActions rejection={rejected()} actions={actions} label="却下された注釈" />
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
            <div class="flex items-center gap-2">
              <span class="font-bold">{current().kind === commentKind ? "コメント" : current().label}</span>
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
                <button class="ml-auto text-xs text-link hover:underline"
                  type="button"
                  onClick={() => props.onOpen(current().id)}
                >
                  詳細を開く
                </button>
              </Show>
            </div>
            {/* Read after the details, so the many streams of the graph do not hold up the summary. */}
            <Show when={current().kind !== commentKind && details.known()}>
              <TipRelations session={props.session} referent={current()} />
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
 * relations and the summary of its details, with a button that opens its detail view. The details are read only while it is open. A
 * mark of the client's own link says that it is being sent while it is pending; once rejected, it gives the reason and
 * the buttons to send the annotation again or discard it, above the label and the text it sent. A rejected referent
 * has no detail view to open. Details the client kept from an earlier opening show at once, with an indicator that
 * they are being refreshed until the server's arrive; it fades in only when the refresh takes a while, and stays a
 * moment once shown.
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
