import { createMemo, createUniqueId, For, Show } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import type { RelationEdge } from "@/core/domain/readModel/RelationGraph";
import { Layout, type LayerEdge, type Point } from "@/web/graph/Layout";

/** How the nodes of a map are placed: by forces, or on layers given by the edges of a hierarchy. */
export type MapLayout = { kind: "force" } | { kind: "layered"; layers: readonly LayerEdge[] };

/** How far an edge bends off the straight line, so the two edges between a pair, one each way, do not overlap. */
const bend = 22;
/** How far an edge stops short of the center of a node, so its arrowhead shows. */
const inset = 12;

/** The curve of an edge from `a` to `b`, bent to its left, and the point halfway along it for its label. */
const curveOf = (a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const control = { x: (a.x + b.x) / 2 + (dy / length) * bend, y: (a.y + b.y) / 2 - (dx / length) * bend };
  const toward = (from: Point, to: Point) => {
    const distance = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: from.x + ((to.x - from.x) / distance) * inset, y: from.y + ((to.y - from.y) / distance) * inset };
  };
  const start = toward(a, control);
  const end = toward(b, control);
  const middle = { x: (start.x + 2 * control.x + end.x) / 4, y: (start.y + 2 * control.y + end.y) / 4 };
  return { path: `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`, middle };
};

/**
 * A map of relations: each referent a labeled node, each edge an arrow from its subject to its object labeled with its
 * relation. Derived edges are dashed, a relation that is not defined shows in the warning color, and a mention is a
 * faint dotted arrow with no label.
 */
export function RelationMap(props: {
  edges: readonly RelationEdge[];
  layout: MapLayout;
  /** The referent drawn as the center, shown even when it has no edges. */
  focus?: ReferentId | undefined;
  labelOf: (referent: ReferentId) => string;
  /** The label of an edge, such as its relation, 未定 for an inverse not defined, or 言及 for a mention. */
  edgeLabelOf: (edge: RelationEdge) => string;
  onOpen: (referent: ReferentId) => void;
}) {
  const marker = `relation-arrow-${createUniqueId()}`;
  const nodes = createMemo(() => {
    const all = [...new Set(props.edges.flatMap((edge) => [edge.subject, edge.object]))];
    return props.focus && !all.includes(props.focus) ? [props.focus, ...all] : all;
  });
  const placed = createMemo(() => {
    const keys = nodes();
    const layout = props.layout;
    return layout.kind === "layered"
      ? Layout.layered(keys, layout.layers)
      : Layout.force(keys, props.edges.map((edge) => ({ from: edge.subject, to: edge.object })));
  });
  const at = (referent: ReferentId): Point => placed().positions.get(referent) ?? { x: 0, y: 0 };

  return (
    <Show when={nodes().length > 0} fallback={<p class="text-sm text-dim">表示する関係はありません</p>}>
      <div class="max-h-[32rem] bg-base border border-dim/30 rounded overflow-auto">
        <svg class="w-full h-auto block"
          style={{ "max-width": `${placed().width}px` }}
          viewBox={`0 0 ${placed().width} ${placed().height}`}
          role="img"
          aria-label="関係性マップ"
          data-testid="relation-map"
        >
          <defs>
            <marker id={marker}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
            </marker>
          </defs>
          <For each={props.edges}>
            {(edge) => {
              const curve = () => curveOf(at(edge.subject), at(edge.object));
              const label = () => props.edgeLabelOf(edge);
              const mention = edge.kind === "mention";
              return (
                <g class="data-[mention]:opacity-60 text-dim data-[undefined]:text-accent"
                  data-testid="relation-edge"
                  data-kind={edge.kind}
                  data-mention={mention}
                  data-undefined={edge.kind === "derived" && edge.relation === undefined}
                  aria-label={`${props.labelOf(edge.subject)} -(${label()})-> ${props.labelOf(edge.object)}`}
                >
                  <path
                    d={curve().path}
                    fill="none"
                    stroke="currentColor"
                    stroke-width={mention ? 1 : 1.5}
                    stroke-dasharray={mention ? "1 4" : edge.kind === "derived" ? "5 4" : undefined}
                    stroke-linecap="round"
                    marker-end={`url(#${marker})`}
                  />
                  {/* A mention says only that the two are associated, so its line carries no label. */}
                  <text
                    x={curve().middle.x}
                    y={curve().middle.y}
                    visibility={mention ? "hidden" : undefined}
                    fill="currentColor"
                    font-size="11"
                    text-anchor="middle"
                    dominant-baseline="middle"
                    paint-order="stroke"
                    stroke="var(--color-base)"
                    stroke-width="4"
                  >
                    {label()}
                  </text>
                </g>
              );
            }}
          </For>
          <For each={nodes()}>
            {(referent) => (
              <g class="cursor-pointer text-link data-[focus]:text-main"
                role="button"
                tabindex="0"
                aria-label={props.labelOf(referent)}
                data-testid="relation-node"
                data-focus={referent === props.focus}
                onClick={() => props.onOpen(referent)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") props.onOpen(referent);
                }}
              >
                <circle cx={at(referent).x} cy={at(referent).y} r="7" fill="currentColor" />
                <text
                  x={at(referent).x}
                  y={at(referent).y + 20}
                  fill="currentColor"
                  font-size="12"
                  text-anchor="middle"
                  paint-order="stroke"
                  stroke="var(--color-base)"
                  stroke-width="4"
                >
                  {props.labelOf(referent)}
                </text>
              </g>
            )}
          </For>
        </svg>
      </div>
    </Show>
  );
}
