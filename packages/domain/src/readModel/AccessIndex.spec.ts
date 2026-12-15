import { describe, expect, it } from "vitest";

import { Actor } from "@/shared/core/es/Actor";
import { DomainEvent } from "@/shared/core/es/DomainEvent";
import type { StoredEvent } from "@/shared/core/es/runtime/Event";

import { AccessIndex } from "./AccessIndex";

const versions = new Map<string, number>();

/** A stored event of `stream`, numbered after the ones made before it for the same stream. */
const event = (stream: string, kind: string, payload: unknown, actor: Actor = Actor.user("alice")): StoredEvent => {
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

const indexOf = (events: readonly StoredEvent[]) => events.reduce(AccessIndex.apply, AccessIndex.empty);

/**
 * A workspace `w` that alice owns, where bob is a commenter, with a document `d` and its section `s`. Bob comments on
 * `d`: the comment `c`, its details `cd` with the section `cs`, and the link `l` from the text of `s` to `c`.
 */
const setup = () => {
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

describe("AccessIndex", () => {
  it("gives the strongest role granted on an ID or above it", () => {
    const index = setup();
    expect(AccessIndex.roleOf(index, "alice", "s")).toBe("owner");
    expect(AccessIndex.roleOf(index, "bob", "s")).toBe("commenter");
    expect(AccessIndex.roleOf(index, "carol", "s")).toBeUndefined();
  });

  it("lets the creator of a comment act as an editor on it and its details, and no one else", () => {
    const index = setup();
    expect(AccessIndex.roleOf(index, "bob", "c")).toBe("editor");
    expect(AccessIndex.roleOf(index, "bob", "cs")).toBe("editor");
    const withCarol = AccessIndex.apply(index, event("access:w", "granted", { user: "carol", role: "commenter" }));
    expect(AccessIndex.roleOf(withCarol, "carol", "cs")).toBe("commenter");
  });

  it("drops the creator's rights with their role", () => {
    const index = AccessIndex.apply(setup(), event("access:w", "revoked", { user: "bob" }));
    expect(AccessIndex.roleOf(index, "bob", "cs")).toBeUndefined();
  });

  it("records creators, referent kinds and the scope of a link from the section its text end names", () => {
    const index = setup();
    expect(AccessIndex.node(index, "c")).toMatchObject({ kind: "referent", referentKind: "comment", creator: Actor.user("bob") });
    expect(AccessIndex.node(index, "l")).toMatchObject({ kind: "link", parent: "s", target: { kind: "referent", id: "c" } });
    const resourced = AccessIndex.apply(index, event("link:l", "resourced", {
      source: { kind: "text", section: "cs", start: { piece: "q", offset: 0 }, end: { piece: "q", offset: 0 } },
    }));
    expect(AccessIndex.node(resourced, "l")?.parent).toBe("cs");
  });

  it("returns the same index for events that tell access control nothing", () => {
    const index = setup();
    expect(AccessIndex.apply(index, event("section:s", "rangeRemoved", { from: {}, to: {} }))).toBe(index);
  });
});
