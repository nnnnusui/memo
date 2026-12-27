import { describe, expect, it } from "vitest";

import { Actor } from "../es/Actor";
import { roles, sample } from "./sample";
import { Standing } from "./Standing";

describe("Standing", () => {
  it("gives the role granted on the access an ID names, and nothing for an ID with no assignment", async () => {
    const { load } = sample();
    expect(await Standing.of(roles, load, Actor.user("alice"), "p")).toBe("owner");
    expect(await Standing.of(roles, load, Actor.user("bob"), "p")).toBe("reader");
    expect(await Standing.of(roles, load, Actor.user("carol"), "p")).toBeUndefined();
    expect(await Standing.of(roles, load, Actor.user("alice"), "unknown")).toBeUndefined();
  });

  it("reaches every ID that names an access as its grants change, and no ID that names another", async () => {
    const { load, access, assignment } = sample();
    access("a2", "create", { workspace: "b", owner: "carol" });
    assignment("p", "assign", { access: "a2" });
    access("a", "grant", { user: "bob", role: "writer" });
    expect(await Standing.of(roles, load, Actor.user("bob"), "d")).toBe("writer");
    expect(await Standing.of(roles, load, Actor.user("bob"), "p")).toBeUndefined();
    expect(await Standing.of(roles, load, Actor.user("carol"), "p")).toBe("owner");
  });

  it("gives a user the strongest of their own grant, the signed-in users' and everyone's", async () => {
    const { load, access } = sample();
    access("a", "grantGroup", { group: "everyone", role: "reader" });
    expect(await Standing.of(roles, load, Actor.user("carol"), "p")).toBe("reader");
    access("a", "grantGroup", { group: "signedIn", role: "writer" });
    expect(await Standing.of(roles, load, Actor.user("carol"), "p")).toBe("writer");
    expect(await Standing.of(roles, load, Actor.user("alice"), "p")).toBe("owner");
    expect(await Standing.of(roles, load, Actor.anonymous("guest-1"), "p")).toBe("reader");
    access("a", "revokeGroup", { group: "everyone" });
    expect(await Standing.of(roles, load, Actor.anonymous("guest-1"), "p")).toBeUndefined();
  });

  it("ignores a grant of a role outside the ladder", async () => {
    const { load, access } = sample();
    access("a", "grant", { user: "carol", role: "admin" });
    expect(await Standing.of(roles, load, Actor.user("carol"), "p")).toBeUndefined();
  });
});
