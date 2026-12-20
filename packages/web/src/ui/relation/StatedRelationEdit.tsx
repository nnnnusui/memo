import { For, Show, type ParentProps } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import type { RelationEdge } from "@/core/domain/readModel/RelationGraph";
import type { ReferentState } from "@/core/domain/referent/Referent";
import { Referents } from "@/web/notes/Referents";
import { Annotate, type Step } from "@/web/notes/Annotate";
import type { ClientSession } from "@/web/sync/ClientSession";
import { useReadOnly } from "@/web/fn/context/ReadOnly";
import { ButtonMutation } from "@/web/ui/ButtonMutation";
import { Icon } from "@/web/ui/icon";
import { removeIcon } from "@/web/ui/icon/names";

import type { Operation } from "../operation";

/**
 * The controls of a stated relation: a select of `relations` that changes the relation its link states, then the
 * children, such as the other end, and an icon button that removes the relation by deleting the link. While
 * `useReadOnly()` is, only the name of the relation and the children show.
 */
export const StatedRelationEdit = (props: ParentProps<{
  session: ClientSession;
  edge: Extract<RelationEdge, { kind: "stated" }>;
  relations: readonly ReferentState[];
  /** The operation of the list it is in, which shows where a change stands, as the row is rebuilt with the graph. */
  operation: Operation;
}>) => {
  const send = (step: Step) => props.operation.send([step]);
  const readOnly = useReadOnly();
  const name = () => props.relations.find((relation) => relation.id === props.edge.relation)?.label ?? "(missing)";
  return (
    <Show when={!readOnly()} fallback={<><span data-testid="relation-name">{name()}</span>{props.children}</>}>
      <select class="px-1 bg-base border border-dim/40 rounded"
        aria-label="関係"
        onChange={(event) => send(Annotate.relabel(props.edge.link, event.currentTarget.value as ReferentId))}
      >
        <For each={props.relations}>
          {(relation) => <option value={relation.id} selected={relation.id === props.edge.relation}>{Referents.nameOf(relation)}</option>}
        </For>
      </select>
      {props.children}
      <ButtonMutation class="px-1 text-dim hover:text-accent"
        aria-label="関係を削除"
        title="関係を削除"
        onApply={() => send(Annotate.unrelate(props.edge.link))}
      >
        <Icon icon={removeIcon} />
      </ButtonMutation>
    </Show>
  );
};
