import { Actor } from "@/shared/core/es/Actor";
import { DomainEvent } from "@/shared/core/es/DomainEvent";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { AccessIndex } from "./AccessIndex";

/** Events and a sample scope tree for the specs of access control. */

const versions = new Map<string, number>();

/** A stored event of `stream`, numbered after the ones made before it for the same stream. */
export const event = (stream: string, kind: string, payload: unknown, actor: Actor = Actor.user("alice")): StoredEvent => {
  const version = (versions.get(stream) ?? 0) + 1;
  versions.set(stream, version);
  return {
    stream,
    version,
    kind,
    payload,
    metadata: { id: DomainEvent.Id.from(crypto.randomUUID()), timestamp: DomainEvent.Timestamp.from(0), actor },
  };
};

export const indexOf = (events: readonly StoredEvent[]) => events.reduce(AccessIndex.apply, AccessIndex.empty);

/**
 * A workspace `w` that alice owns, where bob is a commenter, with a document `d` and its section `s`. Bob comments on
 * `d`: the comment `c`, its details `cd` with the section `cs`, and the link `l` from the text of `s` to `c`.
 */
export const sampleIndex = () => {
  versions.clear();
  const bob = Actor.user("bob");
  return indexOf([
    event("workspace:w", "created", { id: "w", name: "W" }),
    event("access:w", "opened", { scope: "w", owner: "alice" }),
    event("access:w", "granted", { user: "bob", role: "commenter" }),
    event("document:d", "created", { id: "d", title: "D", parent: { kind: "workspace", id: "w" } }),
    event("section:s", "created", { id: "s", document: "d" }),
    event("section:s", "textWritten", { piece: { id: "p", text: "ES" }, after: null }),
    event("referent:c", "created", { id: "c", kind: "comment", label: "ES", parent: { kind: "document", id: "d" } }, bob),
    event("document:cd", "created", { id: "cd", title: "ES", parent: { kind: "referent", id: "c" } }, bob),
    event("section:cs", "created", { id: "cs", document: "cd" }, bob),
    event("link:l", "created", {
      id: "l",
      kind: "refersTo",
      source: { kind: "text", section: "s", start: { piece: "p", offset: 0 }, end: { piece: "p", offset: 1 } },
      target: { kind: "referent", id: "c" },
    }, bob),
  ]);
};
