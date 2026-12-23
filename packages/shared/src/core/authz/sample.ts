import { Actor } from "../es/Actor";
import { DomainEvent } from "../es/DomainEvent";
import type { StoredEvent } from "../es/runtime/Event";
import { RoleLadder } from "./RoleLadder";
import { createScopeIndex, isUser } from "./ScopeIndex";

/**
 * A small project for the specs of the engine: books hold pages, and a page may be a draft, which its creator may
 * write while they can read the book.
 */

export type SampleRole = "reader" | "writer" | "owner";
export type SampleAttributes = { draft: boolean };

export const roles = RoleLadder.of<SampleRole>(["reader", "writer", "owner"]);

export const scopes = createScopeIndex<SampleRole, SampleAttributes>({
  roles,
  read: "reader",
  owner: "owner",
  relations: (event) => {
    const payload = event.payload as Record<string, unknown>;
    if (event.stream.startsWith("page:") && event.kind === "created") {
      return { parent: payload.book as string, draft: payload.draft === true };
    }
    return undefined;
  },
  elevate: (node, actor, role) =>
    node.draft === true && actor.kind === "user" && isUser(node.creator, actor.id) && roles.includes(role, "reader")
      ? "writer"
      : undefined,
});

const revisions = new Map<string, number>();

/** A stored event of `stream`, numbered after the ones made before it for the same stream. */
export const event = (stream: string, kind: string, payload: unknown, actor: Actor = Actor.user("alice")): StoredEvent => {
  const revision = (revisions.get(stream) ?? 0) + 1;
  revisions.set(stream, revision);
  return {
    stream,
    revision,
    kind,
    payload,
    metadata: { id: DomainEvent.Id.from(crypto.randomUUID()), timestamp: DomainEvent.Timestamp.from(0), actor },
  };
};

/** Book `b`, owned by alice, where bob reads; bob's draft page `d` and alice's page `p` in it. */
export const sampleIndex = () => {
  revisions.clear();
  return [
    event("book:b", "created", {}),
    event("access:b", "opened", { scope: "b", owner: "alice" }),
    event("access:b", "granted", { user: "bob", role: "reader" }),
    event("page:p", "created", { book: "b" }),
    event("page:d", "created", { book: "b", draft: true }, Actor.user("bob")),
  ].reduce(scopes.apply, scopes.empty);
};
