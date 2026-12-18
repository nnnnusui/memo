import { createMemo, createSignal, For, Show } from "solid-js";

import type { ReferentId, WorkspaceId } from "@/core/domain/id";
import { memoKind, topicKind, type ReferentState } from "@/core/domain/referent/Referent";
import type { Target } from "@/shared/core/es/runtime/Command";
import { cn } from "@/web/fn/cn";
import { createRevision } from "@/web/fn/createRevision";
import { Annotate } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { ButtonMutation } from "../ButtonMutation";
import { EditMode, EditToggle } from "../EditScope";
import { OperationNote, useOperation } from "../operation";
import { ReferentDetail } from "../ReferentDetail";
import { RelationFocusProvider, useRelationFocus } from "../relation/RelationFocus";
import { RelationMapPanel } from "../relation/RelationMapPanel";
import { RelationSidePanel } from "../relation/RelationSidePanel";
import { mayWrite, useRole } from "../role";
import { useAggregate, useAggregates, useWatch } from "../subscription";
import { useRejectionToasts } from "../toast/RejectionToasts";
import { MemoEditor } from "./MemoEditor";

/** The title a new memo starts with, as a referent needs a label. */
const untitled = "無題のメモ";

/** What the right column shows: the detail view of a referent, or the relation map; nothing while it is closed. */
type Side = { kind: "detail"; referent: ReferentId } | { kind: "map" } | undefined;

const byLabel = (a: ReferentState, b: ReferentState) => a.label.localeCompare(b.label);

/**
 * The notebook of `workspace`: its memos above its topics on the left, the memo opened in the middle, and on the right,
 * when opened, the detail view of a topic or the relation map, with the side panel of the relations in focus below. A
 * memo opens in the middle, from the list, the map or a mark; any other referent opens on the right. It starts on the
 * memo `initial`, and is edited from the start by a user who may write, until its `EditToggle` switches it to reading.
 */
export function NotebookView(props: { session: ClientSession; workspace: WorkspaceId; initial?: ReferentId }) {
  useRejectionToasts(() => props.session);
  const revision = createRevision((listener) => props.session.subscribe(listener));
  useAggregate(() => ({ kind: "access", id: props.workspace }));
  const role = useRole(() => props.session, () => [props.workspace]);
  const referentIds = useWatch(() => ({ kind: "referentsOf", workspace: props.workspace }));
  useAggregates(() => (referentIds() ?? []).map((id): Target => ({ kind: "referent", id })));
  const referents = createMemo(() => (revision(), Referents.referentsOf(props.session, referentIds() ?? [])));
  const memos = createMemo(() => referents().filter((it) => it.kind === memoKind));
  const topics = createMemo(() => referents().filter((it) => it.kind === topicKind).sort(byLabel));

  const [memo, setMemo] = createSignal(props.initial);
  const [side, setSide] = createSignal<Side>();
  const open = (id: ReferentId) => {
    if (Referents.get(props.session, id)?.kind === memoKind) setMemo(id);
    else setSide({ kind: "detail", referent: id });
  };
  const adding = useOperation(props.session);
  const addMemo = () => {
    const created = Annotate.newMemo(untitled, props.workspace);
    adding.send(created.steps);
    setMemo(created.memo);
  };
  const detail = () => {
    const current = side();
    return current?.kind === "detail" ? current.referent : undefined;
  };

  return (
    <RelationFocusProvider>
      <EditMode label="メモ帳" writable={mayWrite(role())} initial>
        <div class="h-screen flex flex-col">
          <header class="px-4 py-2 border-b border-dim/40 flex items-center gap-3">
            <h1 class="font-bold text-lg">memo</h1>
            <EditToggle class="p-1 text-base/none" />
            <button class="px-2 py-0.5 border border-dim/40 rounded text-sm text-dim hover:text-main"
              type="button"
              aria-expanded={side()?.kind === "map" ? "true" : "false"}
              onClick={() => setSide(side()?.kind === "map" ? undefined : { kind: "map" })}
            >
              関係性マップ
            </button>
            <a class="ml-auto text-sm text-link hover:underline"
              href="#/prototype"
            >プロトタイプ</a>
          </header>
          <div class="flex-1 min-h-0 flex">
            <nav class="shrink-0 w-64 p-3 border-r border-dim/40 flex flex-col gap-4 overflow-y-auto"
              aria-label="メモとトピック"
            >
              <section class="flex flex-col gap-1"
                aria-label="メモ"
              >
                <div class="flex items-center gap-2">
                  <h2 class="font-bold text-sm text-dim">メモ</h2>
                  <ButtonMutation class="ml-auto px-2 py-0.5 border border-dim/40 rounded text-xs text-dim hover:text-main"
                    onApply={addMemo}
                  >
                    新しいメモ
                  </ButtonMutation>
                </div>
                <OperationNote session={props.session} operation={adding} />
                <ReferentList referents={memos()} current={memo()} empty="メモはまだありません" onOpen={setMemo} />
              </section>
              <section class="flex flex-col gap-1"
                aria-label="トピック"
              >
                <h2 class="font-bold text-sm text-dim">トピック</h2>
                <ReferentList referents={topics()} current={detail()} empty="トピックはまだありません" onOpen={open} />
              </section>
            </nav>
            <main class="flex-1 min-w-0 p-4 overflow-y-auto">
              <Show when={memo()} keyed fallback={<p class="text-sm text-dim">メモを選んでください</p>}>
                {(id) => <MemoEditor session={props.session} memo={id} onOpen={open} />}
              </Show>
            </main>
            <SideColumn session={props.session} workspace={props.workspace} side={side()} onOpen={open} onClose={() => setSide(undefined)} />
          </div>
        </div>
      </EditMode>
    </RelationFocusProvider>
  );
}

/** A list of `referents` by label, the one `current` marked as the one shown. */
function ReferentList(props: {
  referents: readonly ReferentState[];
  current: ReferentId | undefined;
  empty: string;
  onOpen: (referent: ReferentId) => void;
}) {
  return (
    <ul class="flex flex-col text-sm">
      <For each={props.referents} fallback={<li class="text-dim">{props.empty}</li>}>
        {(referent) => (
          <li>
            <button
              class={cn(
                "w-full",
                "px-2 py-1 aria-[current]:bg-link/20 hover:bg-link/10 rounded",
                "text-left truncate aria-[current]:text-link",
              )}
              type="button"
              aria-current={referent.id === props.current ? "true" : undefined}
              onClick={() => props.onOpen(referent.id)}
            >
              {referent.label}
            </button>
          </li>
        )}
      </For>
    </ul>
  );
}

/** The right column: what `side` names, and the side panel of the relations in focus; not drawn while both are closed. */
function SideColumn(props: {
  session: ClientSession;
  workspace: WorkspaceId;
  side: Side;
  onOpen: (referent: ReferentId) => void;
  onClose: () => void;
}) {
  const focus = useRelationFocus();
  return (
    <Show when={props.side !== undefined || focus.referent() !== undefined}>
      <aside class="shrink-0 w-[28rem] p-3 border-l border-dim/40 flex flex-col gap-3 overflow-y-auto"
        aria-label="サイド"
      >
        <Show when={props.side?.kind === "detail" ? props.side.referent : undefined} keyed>
          {(referent) => <ReferentDetail session={props.session} referent={referent} onOpen={props.onOpen} onClose={props.onClose} />}
        </Show>
        <Show when={props.side?.kind === "map"}>
          <RelationMapPanel session={props.session} workspace={props.workspace} onOpen={props.onOpen} onClose={props.onClose} />
        </Show>
        <Show when={focus.referent()} keyed>
          {(referent) => <RelationSidePanel session={props.session} workspace={props.workspace} referent={referent} onOpen={props.onOpen} />}
        </Show>
      </aside>
    </Show>
  );
}
