import { describe, expect, it } from "vitest";

import { Actor } from "../es/Actor";
import { event, sampleIndex, scopes } from "./sample";

describe("createScopeIndex", () => {
  it("gives the strongest role granted on an ID or above it", () => {
    const index = sampleIndex();
    expect(scopes.roleOf(index, Actor.user("alice"), "p")).toBe("owner");
    expect(scopes.roleOf(index, Actor.user("bob"), "p")).toBe("reader");
    expect(scopes.roleOf(index, Actor.user("carol"), "p")).toBeUndefined();
  });

  it("raises a role where the project's elevate says, for as long as the role it builds on holds", () => {
    const index = sampleIndex();
    expect(scopes.roleOf(index, Actor.user("bob"), "d")).toBe("writer");
    const revoked = scopes.apply(index, event("access:b", "revoked", { user: "bob" }));
    expect(scopes.roleOf(revoked, Actor.user("bob"), "d")).toBeUndefined();
  });

  it("records the kind, the creator and the relations of each node, and keeps an access stream out of the tree", () => {
    const index = scopes.apply(sampleIndex(), event("access:d", "opened", { scope: "d", owner: "alice" }));
    expect(scopes.node(index, "d")).toEqual({ kind: "page", parent: "b", draft: true, creator: Actor.user("bob") });
    expect(scopes.roleOf(index, Actor.user("alice"), "d")).toBe("owner");
  });

  it("gives a user the strongest of their own grant, the signed-in users' and everyone's", () => {
    const index = [
      event("access:b", "groupGranted", { group: "everyone", role: "reader" }),
      event("access:p", "opened", { scope: "p", owner: "alice" }),
      event("access:p", "groupGranted", { group: "signedIn", role: "writer" }),
    ].reduce(scopes.apply, sampleIndex());
    expect(scopes.roleOf(index, Actor.user("carol"), "p")).toBe("writer");
    expect(scopes.roleOf(index, Actor.user("carol"), "b")).toBe("reader");
    expect(scopes.roleOf(index, Actor.anonymous("guest-1"), "p")).toBe("reader");
    expect(scopes.canRead(index, Actor.anonymous("guest-1"), "d")).toBe(true);
    const revoked = scopes.apply(index, event("access:b", "groupRevoked", { group: "everyone" }));
    expect(scopes.roleOf(revoked, Actor.anonymous("guest-1"), "p")).toBeUndefined();
  });

  it("gives an anonymous actor nothing but everyone's role, and never the owner role through a group", () => {
    const index = scopes.apply(sampleIndex(), event("access:b", "groupGranted", { group: "everyone", role: "owner" }));
    expect(scopes.roleOf(index, Actor.anonymous("guest-1"), "p")).toBeUndefined();
    expect(scopes.roleOf(index, Actor.user("carol"), "p")).toBeUndefined();
  });

  it("ignores a grant of a role outside the ladder", () => {
    const index = scopes.apply(sampleIndex(), event("access:b", "granted", { user: "carol", role: "admin" }));
    expect(scopes.roleOf(index, Actor.user("carol"), "p")).toBeUndefined();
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
