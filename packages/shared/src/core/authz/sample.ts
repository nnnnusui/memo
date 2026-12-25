import { DomainEvent } from "../es/DomainEvent";
import type { AnyAggregate } from "../es/runtime/Aggregate";
import { Command } from "../es/runtime/Command";
import { createAccess, type AccessState } from "./Access";
import { RoleLadder } from "./RoleLadder";
import { createScopes, type AccessLoader } from "./Scopes";

/**
 * A small project for the specs of the engine: books hold pages, and a page may be a draft, which a reader of the book
 * may write as far as the domain's rule allows, such as its creator.
 */

export type SampleRole = "reader" | "writer" | "owner";
export type SampleAttributes = { draft: boolean };
export type SampleAccess = AccessState<SampleRole, SampleAttributes>;

export const roles = RoleLadder.of<SampleRole>(["reader", "writer", "owner"]);

export const scopes = createScopes<SampleRole, SampleAttributes>({
  roles,
  read: "reader",
  delegate: (access) => (access.attributes.draft === true ? { from: "reader", to: "writer" } : undefined),
});

const access = createAccess<SampleRole, SampleAttributes>("owner") as unknown as AnyAggregate;

/** The accesses of the sample by ID, changed by commands of the access aggregate, as the bus would. */
export const createSample = () => {
  const accesses = new Map<string, SampleAccess>();
  const send = (id: string, kind: string, payload: unknown) => {
    const result = access.handle(accesses.get(id), Command.create(kind, payload));
    if (!result.ok) throw new Error(`${kind} on ${id}: ${JSON.stringify(result.error)}`);
    for (const input of result.events) {
      const metadata = { id: DomainEvent.Id.from(crypto.randomUUID()), timestamp: DomainEvent.Timestamp.from(0) };
      accesses.set(id, access.apply(accesses.get(id), { ...input, metadata }) as SampleAccess);
    }
  };
  const load: AccessLoader<SampleRole, SampleAttributes> = async (id) => accesses.get(id);
  return { send, load };
};

/** Book `b`, owned by alice, where bob reads; alice's page `p` and the draft page `d` in it. */
export const sample = () => {
  const made = createSample();
  made.send("b", "attach", { scope: "b", kind: "book" });
  made.send("b", "open", { scope: "b", owner: "alice" });
  made.send("b", "grant", { user: "bob", role: "reader" });
  made.send("p", "attach", { scope: "p", kind: "page", parent: "b" });
  made.send("d", "attach", { scope: "d", kind: "page", parent: "b", attributes: { draft: true } });
  return made;
};
