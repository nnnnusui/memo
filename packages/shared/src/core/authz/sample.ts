import { DomainEvent } from "../es/DomainEvent";
import type { AnyAggregate } from "../es/runtime/Aggregate";
import { Command } from "../es/runtime/Command";
import { createAccess, type AccessState } from "./Access";
import { createAssignment, type AssignmentState } from "./Assignment";
import { RoleLadder } from "./RoleLadder";
import type { AccessLoaders } from "./Standing";

/**
 * A small project for the specs of the engine: books hold pages, and a page may be a draft, which a reader may write
 * as far as the domain's rule allows, such as its creator.
 */

export type SampleRole = "reader" | "writer" | "owner";
export type SampleAttributes = { draft?: boolean };

export const roles = RoleLadder.of<SampleRole>(["reader", "writer", "owner"]);

/** The states of one kind of aggregate by ID, changed by its commands, as the bus would. */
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

/**
 * Book `b` with the access `a`, owned by alice, where bob reads, which its page `p` and its draft page `d` name too.
 */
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
