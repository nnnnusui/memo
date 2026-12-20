import { describe, expect, it } from "vitest";

import { Actor } from "@/shared/core/es/Actor";

import { event, sampleIndex as setup } from "./accessFixture";
import { AccessIndex } from "./AccessIndex";

describe("AccessIndex", () => {
  it("gives the strongest role granted on an ID or above it", () => {
    const index = setup();
    expect(AccessIndex.roleOf(index, Actor.user("alice"), "s")).toBe("owner");
    expect(AccessIndex.roleOf(index, Actor.user("bob"), "s")).toBe("commenter");
    expect(AccessIndex.roleOf(index, Actor.user("carol"), "s")).toBeUndefined();
  });

  it("lets the creator of a comment act as an editor on it and its details, and no one else", () => {
    const index = setup();
    expect(AccessIndex.roleOf(index, Actor.user("bob"), "c")).toBe("editor");
    expect(AccessIndex.roleOf(index, Actor.user("bob"), "cs")).toBe("editor");
    const withCarol = AccessIndex.apply(index, event("access:w", "granted", { user: "carol", role: "commenter" }));
    expect(AccessIndex.roleOf(withCarol, Actor.user("carol"), "cs")).toBe("commenter");
  });

  it("records the document a referent names as its details, at its creation or later", () => {
    const index = setup();
    expect(AccessIndex.node(index, "m")).toMatchObject({ referentKind: "memo", details: "d" });
    expect(AccessIndex.node(index, "d")).toMatchObject({ parent: "m" });
    const described = AccessIndex.apply(index, event("referent:t", "described", { details: "td" }));
    expect(AccessIndex.node(described, "t")).toMatchObject({ details: "td" });
  });

  it("moves a comment promoted to a topic to its workspace, where its creator is no longer an editor", () => {
    const index = AccessIndex.apply(setup(), event("referent:c", "promoted", { parent: { kind: "workspace", id: "w" } }));
    expect(AccessIndex.node(index, "c")).toMatchObject({ parent: "w", referentKind: "topic" });
    expect(AccessIndex.roleOf(index, Actor.user("bob"), "cs")).toBe("commenter");
  });

  it("drops the creator's rights with their role", () => {
    const index = AccessIndex.apply(setup(), event("access:w", "revoked", { user: "bob" }));
    expect(AccessIndex.roleOf(index, Actor.user("bob"), "cs")).toBeUndefined();
  });

  it("records creators, referent kinds and the scope of a link from the chunk its text end names", () => {
    const index = setup();
    expect(AccessIndex.node(index, "c")).toMatchObject({ kind: "referent", referentKind: "comment", creator: Actor.user("bob") });
    expect(AccessIndex.node(index, "l")).toMatchObject({ kind: "link", parent: "s", target: { kind: "referent", id: "c" } });
    const resourced = AccessIndex.apply(index, event("link:l", "resourced", {
      source: { kind: "text", chunk: "cs", start: { piece: "q", offset: 0 }, end: { piece: "q", offset: 0 } },
    }));
    expect(AccessIndex.node(resourced, "l")?.parent).toBe("cs");
  });

  it("keeps the creator of a scope when its access is opened by someone else", () => {
    const index = AccessIndex.apply(setup(), event("access:d", "opened", { scope: "d", owner: "alice" }, Actor.user("alice")));
    expect(AccessIndex.node(index, "d")).toMatchObject({ kind: "document", creator: Actor.user("alice") });
    const byOther = AccessIndex.apply(setup(), event("access:cd", "opened", { scope: "cd", owner: "alice" }, Actor.user("alice")));
    expect(AccessIndex.node(byOther, "cd")?.creator).toEqual(Actor.user("bob"));
  });

  it("returns the same index for events that tell access control nothing", () => {
    const index = setup();
    expect(AccessIndex.apply(index, event("textChunk:s", "rangeRemoved", { from: {}, to: {} }))).toBe(index);
  });
});
