import { createMemo, createSignal, Show } from "solid-js";

import type { ReferentId, WorkspaceId } from "@/core/domain/id";
import { RelationGraph } from "@/core/domain/readModel/RelationGraph";
import { Annotate } from "@/web/notes/Annotate";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { OperationNote, useOperation } from "../operation";
import type { RelationGraphReader } from "./useRelationGraph";
import { RelationPicker, resolveChoice, type RelationChoice } from "./RelationPicker";

const button = "rounded border border-link/60 px-2 py-0.5 text-sm text-link hover:bg-link/10 disabled:opacity-50";

/**
 * The properties of the relation `relation`: its inverse, found through its broader relations when it has none of its
 * own, and the relations it is a sub-relation of, with the forms to define them. `compact` shows only the form for the
 * inverse, as the side panel does for an inverse that is not defined.
 */
export function RelationProperties(props: {
  session: ClientSession;
  workspace: WorkspaceId;
  relation: ReferentId;
  graph: RelationGraphReader;
  compact?: boolean;
}) {
  const [inverse, setInverse] = createSignal<RelationChoice>();
  const [broader, setBroader] = createSignal<RelationChoice>();
  const label = (id: ReferentId | undefined) => (id ? Referents.get(props.session, id)?.label : undefined) ?? "(missing)";
  const own = createMemo(() => props.graph.vocabulary().inverses.get(props.relation)?.[0]);
  const found = createMemo(() => RelationGraph.inverse(props.relation, props.graph.vocabulary()));
  const supers = createMemo(() => RelationGraph.superRelations(props.relation, props.graph.vocabulary()));

  const operation = useOperation(props.session);
  const defineInverse = (choice: RelationChoice) => {
    const { relation, steps } = resolveChoice(choice, props.workspace);
    operation.send([...steps, Annotate.defineInverse(props.relation, relation)]);
    setInverse(undefined);
  };
  const defineBroader = (choice: RelationChoice) => {
    const { relation, steps } = resolveChoice(choice, props.workspace);
    operation.send([...steps, Annotate.defineBroader(props.relation, relation)]);
    setBroader(undefined);
  };

  return (
    <div class="flex flex-col gap-2 text-sm"
      data-testid="relation-properties"
    >
      <Show when={!props.compact}>
        <p>
          <span class="text-dim">逆関係: </span>
          <Show when={found()} fallback={<span class="text-accent">未定</span>}>
            {(id) => (
              <span>
                {id() === props.relation ? `${label(id())} (対称)` : label(id())}
                <Show when={own() === undefined}><span class="text-dim"> (上位関係から)</span></Show>
              </span>
            )}
          </Show>
        </p>
        <p>
          <span class="text-dim">上位関係: </span>
          {supers().length === 0 ? "なし" : supers().map(label).join(" ⊂ ")}
        </p>
      </Show>
      <Show when={own() === undefined}>
        <div class="flex flex-col gap-1">
          <span class="text-xs text-dim">「{label(props.relation)}」の逆関係を定める</span>
          <RelationPicker relations={props.graph.relations()} value={inverse()} onChange={setInverse} label="逆関係" />
          <div class="flex flex-wrap gap-1">
            <button class={button}
              type="button"
              disabled={inverse() === undefined}
              onClick={() => {
                const choice = inverse();
                if (choice) defineInverse(choice);
              }}
            >
              逆関係にする
            </button>
            <button class={button}
              type="button"
              onClick={() => defineInverse({ kind: "existing", id: props.relation, label: label(props.relation) })}
            >
              対称な関係にする
            </button>
          </div>
        </div>
      </Show>
      <Show when={!props.compact}>
        <div class="flex flex-col gap-1">
          <span class="text-xs text-dim">上位関係を加える</span>
          <RelationPicker
            relations={props.graph.relations()}
            value={broader()}
            onChange={setBroader}
            label="上位関係"
            exclude={[props.relation]}
          />
          <div>
            <button class={button}
              type="button"
              disabled={broader() === undefined}
              onClick={() => {
                const choice = broader();
                if (choice) defineBroader(choice);
              }}
            >
              上位関係にする
            </button>
          </div>
        </div>
      </Show>
      <OperationNote session={props.session} operation={operation} />
    </div>
  );
}
