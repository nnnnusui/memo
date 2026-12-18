import { For, type ParentProps } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import type { RelationEdge } from "@/core/domain/readModel/RelationGraph";
import type { ReferentState } from "@/core/domain/referent/Referent";
import { Annotate, type Step } from "@/web/notes/Annotate";
import type { ClientSession } from "@/web/sync/ClientSession";
import { Icon } from "@/web/ui/icon";
import { removeIcon } from "@/web/ui/icon/names";

import type { Operation } from "../operation";

/**
 * The controls of a stated relation: a select of `relations` that changes the relation its link states, then the
 * children, such as the other end, and an icon button that removes the relation by deleting the link.
 */
export const StatedRelationEdit = (props: ParentProps<{
  session: ClientSession;
  edge: Extract<RelationEdge, { kind: "stated" }>;
  relations: readonly ReferentState[];
  /** The operation of the list it is in, which shows where a change stands, as the row is rebuilt with the graph. */
  operation: Operation;
}>) => {
  const send = (step: Step) => props.operation.send([step]);
  return (
    <>
      <select class="px-1 bg-base border border-dim/40 rounded"
        aria-label="関係"
        onChange={(event) => send(Annotate.relabel(props.edge.link, event.currentTarget.value as ReferentId))}
      >
        <For each={props.relations}>
          {(relation) => <option value={relation.id} selected={relation.id === props.edge.relation}>{relation.label}</option>}
        </For>
      </select>
      {props.children}
      <button class="px-1 text-dim hover:text-accent"
        type="button"
        aria-label="関係を削除"
        title="関係を削除"
        onClick={() => send(Annotate.unrelate(props.edge.link))}
      >
        <Icon icon={removeIcon} />
      </button>
    </>
  );
};
