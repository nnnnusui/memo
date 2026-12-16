import { describe, expect, it } from "vitest";

import { Actor } from "../es/Actor";
import { event, sampleIndex, scopes } from "./sample";

describe("createScopeIndex", () => {
  it("gives the strongest role granted on an ID or above it", () => {
    const index = sampleIndex();
    expect(scopes.roleOf(index, "alice", "p")).toBe("owner");
    expect(scopes.roleOf(index, "bob", "p")).toBe("reader");
    expect(scopes.roleOf(index, "carol", "p")).toBeUndefined();
  });

  it("raises a role where the project's elevate says, for as long as the role it builds on holds", () => {
    const index = sampleIndex();
    expect(scopes.roleOf(index, "bob", "d")).toBe("writer");
    const revoked = scopes.apply(index, event("access:b", "revoked", { user: "bob" }));
    expect(scopes.roleOf(revoked, "bob", "d")).toBeUndefined();
  });

  it("records the kind, the creator and the relations of each node, and keeps an access stream out of the tree", () => {
    const index = scopes.apply(sampleIndex(), event("access:d", "opened", { scope: "d", owner: "alice" }));
    expect(scopes.node(index, "d")).toEqual({ kind: "page", parent: "b", draft: true, creator: Actor.user("bob") });
    expect(scopes.roleOf(index, "alice", "d")).toBe("owner");
  });

  it("ignores a grant of a role outside the ladder", () => {
    const index = scopes.apply(sampleIndex(), event("access:b", "granted", { user: "carol", role: "admin" }));
    expect(scopes.roleOf(index, "carol", "p")).toBeUndefined();
  });

  it("lets the system read everything, and a user what they hold the read role on", () => {
    const index = sampleIndex();
    expect(scopes.canRead(index, Actor.system, "p")).toBe(true);
    expect(scopes.canRead(index, Actor.user("bob"), "p")).toBe(true);
    expect(scopes.canRead(index, Actor.user("carol"), "p")).toBe(false);
  });

  it("returns the same index for events that tell it nothing", () => {
    const index = sampleIndex();
    expect(scopes.apply(index, event("page:p", "renamed", { title: "P" }))).toBe(index);
  });
});
