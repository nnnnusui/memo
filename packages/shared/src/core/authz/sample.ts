import { DomainEvent } from "../es/DomainEvent";
import type { AnyAggregate } from "../es/runtime/Aggregate";
import { Command } from "../es/runtime/Command";
import { createAccess, type AccessState } from "./Access";
import { createAssignment, type AssignmentState } from "./Assignment";
import { RoleLadder } from "./RoleLadder";
import type { AccessLoaders } from "./Standing";

/** Books hold pages. A reader may write a draft page as far as the domain's rule allows. */

export type SampleRole = "reader" | "writer" | "owner";
export type SampleAttributes = { draft?: boolean };

export const roles = RoleLadder.of<SampleRole>(["reader", "writer", "owner"]);

const createStates = <State>(aggregate: AnyAggregate) => {
  const states = new Map<string, State>();
  const send = (id: string, kind: string, payload: unknown) => {
    const result = aggregate.handle(states.get(id), Command.create(kind, payload));
    if (!result.ok) throw new Error(`${kind} on ${id}: ${JSON.stringify(result.error)}`);
    for (const input of result.events) {
      const metadata = { id: DomainEvent.Id.from(crypto.randomUUID()), timestamp: DomainEvent.Timestamp.from(0) };
      states.set(id, aggregate.apply(states.get(id), { ...input, metadata }) as State);
    }
  };
  return { send, load: async (id: string) => states.get(id) };
};

/** The book `b`, its page `p` and its draft page `d` name the access `a`, which alice owns and where bob reads. */
export const sample = () => {
  const accesses = createStates<AccessState<SampleRole>>(createAccess<SampleRole>("owner") as unknown as AnyAggregate);
  const assignments = createStates<AssignmentState<SampleAttributes>>(createAssignment<SampleAttributes>() as unknown as AnyAggregate);
  const load: AccessLoaders<SampleRole, SampleAttributes> = { assignment: assignments.load, access: accesses.load };
  accesses.send("a", "create", { workspace: "b", owner: "alice" });
  accesses.send("a", "grant", { user: "bob", role: "reader" });
  assignments.send("b", "create", { access: "a", workspace: "b", attributes: {} });
  assignments.send("p", "create", { access: "a", follows: "b", workspace: "b", attributes: {} });
  assignments.send("d", "create", { access: "a", follows: "b", workspace: "b", attributes: { draft: true } });
  return { access: accesses.send, assignment: assignments.send, load };
};
