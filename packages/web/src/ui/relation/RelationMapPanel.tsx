import { createMemo, createSignal, For, Show } from "solid-js";

import type { ReferentId, WorkspaceId } from "@/core/domain/id";
import { RelationGraph, type RelationEdge, type RelationSelection } from "@/core/domain/readModel/RelationGraph";
import { createRevision } from "@/web/fn/createRevision";
import { Referents } from "@/web/notes/Referents";
import { Relations } from "@/web/notes/Relations";
import type { ClientSession } from "@/web/sync/ClientSession";

import { RelationMap, type MapLayout } from "./RelationMap";
import { useRelationGraph } from "./useRelationGraph";
import { ReferentKind } from "@/core/domain/model/Vocabulary";

const select = "px-1 bg-base border border-dim/40 rounded";

/**
 * The relation map of a workspace, with the choice of what it draws: the relations, each with its sub-relations, so
 * 血縁 draws a family tree; the referent to center on and how far to go; whether derived inverses, mentions and memos
 * are drawn; and the layout, forces or the layers of a hierarchy such as 親. Memos are left out unless asked for, as a
 * memo mentions many topics and would crowd the map with them.
 */
export function RelationMapPanel(props: {
  session: ClientSession;
  workspace: WorkspaceId;
  onOpen: (referent: ReferentId) => void;
  onClose: () => void;
}) {
  const revision = createRevision((listener) => props.session.subscribe(listener));
  const [mentions, setMentions] = createSignal(true);
  const graph = useRelationGraph(() => props.workspace, mentions);
  const [chosen, setChosen] = createSignal<readonly ReferentId[]>([]);
  const [center, setCenter] = createSignal<ReferentId>();
  const [depth, setDepth] = createSignal(2);
  const [upward, setUpward] = createSignal<ReferentId>();
  const [derived, setDerived] = createSignal(false);
  const [memos, setMemos] = createSignal(false);
  const leftOut = (): ReferentKind[] => (memos() ? [] : [ReferentKind.memo]);

  const selection = createMemo((): RelationSelection => {
    const relations = chosen();
    const around = center();
    return {
      ...(relations.length > 0 ? { relations } : {}),
      ...(around ? { around: { referent: around, depth: depth() } } : {}),
    };
  });
  const selected = createMemo(() =>
    RelationGraph.select(
      Relations.withoutKinds([...graph.edges(), ...graph.mentions()], graph.referents(), leftOut()),
      selection(),
      graph.vocabulary(),
    ));
  // A derived edge runs beside the edge it is derived from, so they are drawn only when asked for; the layers follow
  // them either way, as an inverse may be the only edge that places a node.
  const edges = createMemo(() => (derived() ? selected() : selected().filter((edge) => edge.kind !== "derived")));
  const layout = createMemo((): MapLayout => {
    const relation = upward();
    return relation ? { kind: "layered", layers: Relations.layersOf(selected(), relation, graph.vocabulary()) } : { kind: "force" };
  });
  const people = createMemo(() => graph.referents().filter((referent) => !leftOut().includes(referent.kind)));
  const toggle = (relation: ReferentId, on: boolean) =>
    setChosen((current) => (on ? [...current, relation] : current.filter((it) => it !== relation)));
  const label = (id: ReferentId) => (revision(), Referents.nameOfId(props.session, id) ?? "(missing)");
  const edgeLabel = (edge: RelationEdge) => (revision(), Relations.edgeLabelOf(props.session, edge));

  return (
    <section class="p-3 border border-dim/40 rounded flex flex-col gap-3"
      aria-label="関係性マップ"
    >
      <header class="flex items-center gap-2">
        <h3 class="font-bold">関係性マップ</h3>
        <button class="ml-auto text-sm text-dim hover:text-main"
          type="button"
          onClick={() => props.onClose()}
        >
          閉じる
        </button>
      </header>
      <fieldset class="flex flex-wrap items-center gap-2 text-sm">
        <legend class="mb-1 text-xs text-dim">描く関係 (下位の関係を含む。選ばなければすべて)</legend>
        <For each={graph.relations()} fallback={<span class="text-dim">関係はまだありません</span>}>
          {(relation) => (
            <label class="flex items-center gap-1">
              <input
                type="checkbox"
                checked={chosen().includes(relation.id)}
                onChange={(event) => toggle(relation.id, event.currentTarget.checked)}
              />
              {Referents.nameOf(relation)}
            </label>
          )}
        </For>
      </fieldset>
      <div class="flex flex-wrap items-center gap-3 text-sm">
        <label class="flex items-center gap-1">
          中心
          <select class={select}
            aria-label="中心"
            onChange={(event) => setCenter((event.currentTarget.value || undefined) as ReferentId | undefined)}
          >
            <option value="">(すべて)</option>
            <For each={people()}>{(referent) => <option value={referent.id}>{Referents.nameOf(referent)}</option>}</For>
          </select>
        </label>
        <Show when={center()}>
          <label class="flex items-center gap-1">
            距離
            <input class="w-14 px-1 bg-base border border-dim/40 rounded"
              type="number"
              min="1"
              max="6"
              aria-label="距離"
              value={depth()}
              onInput={(event) => setDepth(Math.max(1, Number(event.currentTarget.value) || 1))}
            />
          </label>
        </Show>
        <label class="flex items-center gap-1">
          配置
          <select class={select}
            aria-label="配置"
            onChange={(event) => setUpward((event.currentTarget.value || undefined) as ReferentId | undefined)}
          >
            <option value="">自動 (力学)</option>
            <For each={graph.relations()}>
              {(relation) => <option value={relation.id}>階層: 「{Referents.nameOf(relation)}」を上に</option>}
            </For>
          </select>
        </label>
        <label class="flex items-center gap-1">
          <input
            type="checkbox"
            checked={derived()}
            onChange={(event) => setDerived(event.currentTarget.checked)}
          />
          導出した逆関係も描く
        </label>
        <label class="flex items-center gap-1">
          <input
            type="checkbox"
            checked={mentions()}
            onChange={(event) => setMentions(event.currentTarget.checked)}
          />
          注釈による参照も描く
        </label>
        <label class="flex items-center gap-1">
          <input
            type="checkbox"
            checked={memos()}
            onChange={(event) => setMemos(event.currentTarget.checked)}
          />
          メモも描く
        </label>
      </div>
      <RelationMap
        edges={edges()}
        layout={layout()}
        focus={center()}
        labelOf={label}
        edgeLabelOf={edgeLabel}
        onOpen={props.onOpen}
      />
    </section>
  );
}
