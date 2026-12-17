import { createMemo, For, Show } from "solid-js";

import type { ReferentId, WorkspaceId } from "@/core/domain/id";
import { RelationGraph, type RelationEdge } from "@/core/domain/readModel/RelationGraph";
import { createRevision } from "@/web/fn/createRevision";
import { Referents } from "@/web/notes/Referents";
import { Relations } from "@/web/notes/Relations";
import type { ClientSession } from "@/web/sync/ClientSession";

import { useAggregate } from "../subscription";
import { useRelationFocus } from "./RelationFocus";
import { RelationMap } from "./RelationMap";
import { RelationProperties } from "./RelationProperties";
import { useRelationGraph } from "./useRelationGraph";

/**
 * The side panel of a pane: the relations and mentions of the focused referent, one edge away, as a map and as a list. An inverse
 * that is not defined shows as 「未定」, with the form to define it for the relation it is derived from.
 */
export function RelationSidePanel(props: {
  session: ClientSession;
  workspace: WorkspaceId;
  referent: ReferentId;
  onOpen: (referent: ReferentId) => void;
}) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const focus = useRelationFocus();
  const graph = useRelationGraph(() => props.workspace, () => true);
  useAggregate(() => ({ kind: "referent", id: props.referent }));
  const edges = createMemo(() =>
    RelationGraph.select(
      [...graph.edges(), ...graph.mentions()],
      { around: { referent: props.referent, depth: 1 } },
      graph.vocabulary(),
    ));
  const listed = createMemo(() => Relations.edgesOf(props.referent, edges()));
  /** The relations whose inverse is not defined, among the edges shown, each once. */
  const undefinedInverses = createMemo(() =>
    [...new Set(edges().flatMap((edge) => (edge.kind === "derived" && edge.relation === undefined ? [edge.stated] : [])))]);
  const label = (id: ReferentId) => (revision(), Referents.get(props.session, id)?.label ?? "(missing)");
  const edgeLabel = (edge: RelationEdge) => (revision(), Relations.edgeLabelOf(props.session, edge));

  return (
    <aside class="p-3 bg-base border border-link/40 rounded flex flex-col gap-3"
      aria-label="関係"
    >
      <header class="flex items-center gap-2">
        <h3 class="font-bold text-sm">「{label(props.referent)}」の関係</h3>
        <button class="ml-auto text-sm text-dim hover:text-main"
          type="button"
          onClick={() => focus.close()}
        >
          閉じる
        </button>
      </header>
      <RelationMap
        edges={edges()}
        layout={{ kind: "force" }}
        focus={props.referent}
        labelOf={label}
        edgeLabelOf={edgeLabel}
        onOpen={props.onOpen}
      />
      <ul class="flex flex-col gap-0.5 text-sm"
        data-testid="relation-list"
      >
        <For each={listed()} fallback={<li class="text-dim">関係はまだありません</li>}>
          {(edge) => (
            <li class="data-[mention]:text-dim data-[undefined]:text-accent"
              data-mention={edge.kind === "mention"}
              data-undefined={edge.kind === "derived" && edge.relation === undefined}
            >
              {label(edge.subject)} -({edgeLabel(edge)})-&gt; {label(edge.object)}
              <Show when={edge.kind === "derived"}><span class="text-xs text-dim"> (導出)</span></Show>
            </li>
          )}
        </For>
      </ul>
      <For each={undefinedInverses()}>
        {(relation) => (
          <RelationProperties session={props.session} workspace={props.workspace} relation={relation} graph={graph} compact />
        )}
      </For>
    </aside>
  );
}
